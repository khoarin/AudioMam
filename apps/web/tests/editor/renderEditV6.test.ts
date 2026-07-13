import { beforeEach, describe, expect, it } from 'vitest';
import { newEdit, segmentDbToGain, type Edl, type Segment } from '@features/editor/engine/edlModel';
import { renderEditToWav, type SourceResolver } from '@features/editor/engine/renderEdit';
import { clearStretchCache } from '@features/editor/engine/timeStretch';
import type { DecodedAudio } from '@features/editor/engine/waveform';

/**
 * Sprint 21 (T046a, FR-011) — the export renderer mirrors the playback graph for v6 processing:
 * per-segment gain via `segmentDbToGain` (NOT capped at the +6 track bound), equal-power pan, linear
 * fade ramps, and the pre-stretched buffer at the TIMELINE duration. A plain (all-default) edit
 * builds the exact pre-v6 graph — no per-segment nodes (regression guard).
 */

// ---- Fake OfflineAudioContext recording the graph, incl. gain automation + panners. ----
interface FakeParam {
  value: number;
  events: Array<{ kind: 'set' | 'ramp'; value: number; time: number }>;
}
interface FakeGain {
  gain: FakeParam;
  connect: (t: unknown) => void;
}
interface FakePanner {
  pan: { value: number };
  connect: (t: unknown) => void;
}
interface FakeBuffer {
  channels: Float32Array[];
}
interface FakeSource {
  buffer: FakeBuffer | null;
  when?: number;
  offset?: number;
  duration?: number;
  connect: (t: unknown) => void;
  start: (w: number, o: number, d: number) => void;
}

function fakeParam(): FakeParam {
  const p: FakeParam = { value: 1, events: [] };
  return Object.assign(p, {
    setValueAtTime(value: number, time: number) {
      p.events.push({ kind: 'set', value, time });
    },
    linearRampToValueAtTime(value: number, time: number) {
      p.events.push({ kind: 'ramp', value, time });
    },
  });
}

function fakeContext() {
  const gains: FakeGain[] = [];
  const panners: FakePanner[] = [];
  const sources: FakeSource[] = [];
  let created: { numChannels: number; length: number; sampleRate: number } | null = null;
  const ctx = {
    destination: { id: 'dest' },
    createGain(): FakeGain {
      const g: FakeGain = { gain: fakeParam(), connect: () => {} };
      gains.push(g);
      return g;
    },
    createStereoPanner(): FakePanner {
      const p: FakePanner = { pan: { value: 0 }, connect: () => {} };
      panners.push(p);
      return p;
    },
    createBuffer(numberOfChannels: number, length: number): FakeBuffer {
      const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
      return {
        channels,
        copyToChannel(data: Float32Array, i: number) {
          channels[i] = new Float32Array(data);
        },
      } as unknown as FakeBuffer;
    },
    createBufferSource(): FakeSource {
      const s: FakeSource = {
        buffer: null,
        connect: () => {},
        start(w: number, o: number, d: number) {
          this.when = w;
          this.offset = o;
          this.duration = d;
        },
      };
      sources.push(s);
      return s;
    },
    async startRendering(): Promise<AudioBuffer> {
      const { numChannels, length } = created!;
      const data = Array.from({ length: numChannels }, () => new Float32Array(length));
      return {
        numberOfChannels: numChannels,
        length,
        getChannelData: (i: number) => data[i],
      } as unknown as AudioBuffer;
    },
  };
  const factory = (numChannels: number, length: number, sampleRate: number) => {
    created = { numChannels, length, sampleRate };
    return ctx as unknown as OfflineAudioContext;
  };
  return { factory, gains, panners, sources, get created() { return created; } };
}

const SR = 48_000;
const mono = (frames: number, fill = 0.5): DecodedAudio => ({ channels: [new Float32Array(frames).fill(fill)], sampleRate: SR });
const resolverFor = (ids: string[]): SourceResolver => (id) => (ids.includes(id) ? { url: `blob:${id}`, format: 'pcm_wav' } : null);

function edlWith(partial: Partial<Segment>): Edl {
  const base = newEdit(SR);
  const segment: Segment = {
    id: 'seg-1',
    sourceFileId: 'src-1',
    sourceInFrames: 0,
    sourceOutFrames: SR,
    positionFrames: 0,
    ...partial,
  };
  return { ...base, tracks: [{ ...base.tracks[0], segments: [segment] }] };
}

describe('renderEditToWav — v6 processing (FR-011 export consistency)', () => {
  beforeEach(() => clearStretchCache());

  it('a plain (all-default) edit builds the pre-v6 graph: lane gain only, no per-segment nodes', async () => {
    const fc = fakeContext();
    await renderEditToWav(edlWith({}), resolverFor(['src-1']), { createOfflineContext: fc.factory, decode: async () => mono(SR) });
    expect(fc.gains).toHaveLength(1); // ONLY the lane gain — byte-identical graph to spec 029
    expect(fc.panners).toHaveLength(0);
  });

  it('applies segment gain via segmentDbToGain — +24 dB is NOT capped at the +6 track bound', async () => {
    const fc = fakeContext();
    await renderEditToWav(edlWith({ gainDb: 24 }), resolverFor(['src-1']), { createOfflineContext: fc.factory, decode: async () => mono(SR) });
    expect(fc.gains).toHaveLength(2); // lane gain + segment gain
    const segmentGain = fc.gains[1];
    expect(segmentGain.gain.value).toBeCloseTo(segmentDbToGain(24), 3); // ≈ 15.85, not ≈ 2
  });

  it('applies pan through a StereoPannerNode', async () => {
    const fc = fakeContext();
    await renderEditToWav(edlWith({ pan: -1 }), resolverFor(['src-1']), { createOfflineContext: fc.factory, decode: async () => mono(SR) });
    expect(fc.panners).toHaveLength(1);
    expect(fc.panners[0].pan.value).toBe(-1);
  });

  it('applies fade ramps as gain automation at the segment start/end', async () => {
    const fc = fakeContext();
    // 0.1 s fade-in and 0.2 s fade-out on a 1 s segment at position 0.
    await renderEditToWav(edlWith({ fadeInFrames: 4_800, fadeOutFrames: 9_600 }), resolverFor(['src-1']), {
      createOfflineContext: fc.factory,
      decode: async () => mono(SR),
    });
    const events = fc.gains[1].gain.events;
    expect(events).toEqual([
      { kind: 'set', value: 0, time: 0 },
      { kind: 'ramp', value: 1, time: expect.closeTo(0.1, 5) }, // unity at fade-in end
      { kind: 'set', value: 1, time: expect.closeTo(0.8, 5) }, // hold until the fade-out starts
      { kind: 'ramp', value: 0, time: expect.closeTo(1, 5) }, // silent at the segment end
    ]);
  });

  it('renders a STRETCHED segment from its pre-stretched buffer at the TIMELINE duration', async () => {
    const fc = fakeContext();
    await renderEditToWav(edlWith({ stretch: 1.5 }), resolverFor(['src-1']), {
      createOfflineContext: fc.factory,
      decode: async () => mono(SR),
    });
    // The master spans the stretched timeline (1.5 s), not the 1 s source window.
    expect(fc.created?.length).toBe(72_000);
    const src = fc.sources[0];
    expect(src.offset).toBe(0); // the stretched buffer IS the window
    expect(src.duration).toBeCloseTo(1.5, 3);
    expect((src.buffer as unknown as { channels: Float32Array[] }).channels[0]).toHaveLength(72_000);
  });

  it('still honours the per-track output level alongside segment processing', async () => {
    const fc = fakeContext();
    const edl = edlWith({ gainDb: 6 });
    const withLevel = { ...edl, tracks: [{ ...edl.tracks[0], outputLevelDb: -6 }] };
    await renderEditToWav(withLevel, resolverFor(['src-1']), { createOfflineContext: fc.factory, decode: async () => mono(SR) });
    expect(fc.gains[0].gain.value).toBeCloseTo(10 ** (-6 / 20), 3); // lane trim unchanged
    expect(fc.gains[1].gain.value).toBeCloseTo(segmentDbToGain(6), 3); // segment gain applied
  });
});
