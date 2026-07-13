import { describe, expect, it, vi } from 'vitest';
import { newEdit, type Edl, type Segment } from '@features/editor/engine/edlModel';
import {
  renderEditToWav,
  EmptyEditError,
  UnresolvedSourceError,
  ExportTooLargeError,
  type SourceResolver,
} from '@features/editor/engine/renderEdit';
import type { DecodedAudio } from '@features/editor/engine/waveform';

/**
 * Render core (spec 029, T003): flatten an EDL to a PCM WAV master with an OfflineAudioContext,
 * reusing the pure Sprint-16 schedule + the same node recipe as playback. The mix itself is Web
 * Audio's job (integration/quickstart); here we unit-test the WIRING & policy — channel layout,
 * per-track gain, right-channel phase-fix, leading silence span, size cap, and the refusals.
 */

// ---- A minimal fake OfflineAudioContext that records the graph it is asked to build. ----
interface FakeGain { gain: { value: number }; connect: (t: unknown) => void }
interface FakeBuffer { channels: Float32Array[] }
interface FakeSource { buffer: FakeBuffer | null; when?: number; offset?: number; duration?: number; connect: (t: unknown) => void; start: (w: number, o: number, d: number) => void }

function fakeContext() {
  const gains: FakeGain[] = [];
  const sources: FakeSource[] = [];
  let created: { numChannels: number; length: number; sampleRate: number } | null = null;
  const ctx = {
    destination: { id: 'dest' },
    createGain(): FakeGain {
      const g: FakeGain = { gain: { value: 1 }, connect: () => {} };
      gains.push(g);
      return g;
    },
    createBuffer(numberOfChannels: number, length: number, _sr: number): FakeBuffer {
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
  return { factory, gains, sources, get created() { return created; } };
}

const mono = (frames: number, fill = 0.5): DecodedAudio => ({ channels: [new Float32Array(frames).fill(fill)], sampleRate: 48_000 });
const stereo = (frames: number): DecodedAudio => ({ channels: [new Float32Array(frames).fill(0.5), new Float32Array(frames).fill(0.5)], sampleRate: 48_000 });

const resolverFor = (ids: string[]): SourceResolver => (id) => (ids.includes(id) ? { url: `blob:${id}`, format: 'pcm_wav' } : null);

/** Build an EDL by placing segments directly on track 0 at explicit positions. */
function edlWith(
  segs: Array<{ sourceFileId: string; positionFrames: number; lenFrames: number; sourceInFrames?: number; polarityInverted?: boolean }>,
): Edl {
  const base = newEdit(48_000);
  const segments: Segment[] = segs.map((s, i) => ({
    id: `seg-${i}`,
    sourceFileId: s.sourceFileId,
    sourceInFrames: s.sourceInFrames ?? 0,
    sourceOutFrames: (s.sourceInFrames ?? 0) + s.lenFrames,
    positionFrames: s.positionFrames,
    polarityInverted: s.polarityInverted,
  }));
  return { ...base, tracks: [{ ...base.tracks[0], segments }] };
}

describe('renderEditToWav — policy & wiring', () => {
  it('refuses an empty edit (no segments)', async () => {
    const { factory } = fakeContext();
    await expect(renderEditToWav(newEdit(48_000), resolverFor([]), { createOfflineContext: factory, decode: async () => mono(10) }))
      .rejects.toBeInstanceOf(EmptyEditError);
  });

  it('refuses when a segment source cannot be resolved (forbidden/unavailable — FR-010)', async () => {
    const edl = edlWith([{ sourceFileId: 'src-1', positionFrames: 0, lenFrames: 1000 }]);
    const { factory } = fakeContext();
    await expect(renderEditToWav(edl, resolverFor([]), { createOfflineContext: factory, decode: async () => mono(1000) }))
      .rejects.toBeInstanceOf(UnresolvedSourceError);
  });

  it('refuses before rendering when the master would exceed 2 GiB (FR-014)', async () => {
    // 1.1e9 frames × 2 bytes ≈ 2.2 GiB even as mono → refused before any decode/render.
    const huge = 1_100_000_000;
    const edl = edlWith([{ sourceFileId: 'src-1', positionFrames: huge, lenFrames: 1 }]);
    const fc = fakeContext();
    const decode = vi.fn(async () => mono(1));
    await expect(renderEditToWav(edl, resolverFor(['src-1']), { createOfflineContext: fc.factory, decode }))
      .rejects.toBeInstanceOf(ExportTooLargeError);
    expect(fc.created).toBeNull(); // never created the offline context / started rendering
    expect(decode).not.toHaveBeenCalled(); // refused up front, before fetching/decoding sources
  });

  it('spans frame 0 → end of last segment (leading silence included)', async () => {
    // First segment starts at frame 24000 (0.5s of leading silence); last ends at 24000+1000.
    const edl = edlWith([{ sourceFileId: 'src-1', positionFrames: 24_000, lenFrames: 1_000 }]);
    const fc = fakeContext();
    await renderEditToWav(edl, resolverFor(['src-1']), { createOfflineContext: fc.factory, decode: async () => mono(1_000) });
    expect(fc.created?.length).toBe(25_000); // frame 0 → 25000, not 1000
    expect(fc.sources[0].when).toBeCloseTo(0.5); // segment scheduled at 0.5s, after the leading silence
  });

  it('is mono when all sources are mono and no phase-fix', async () => {
    const edl = edlWith([{ sourceFileId: 'm', positionFrames: 0, lenFrames: 1_000 }]);
    const fc = fakeContext();
    await renderEditToWav(edl, resolverFor(['m']), { createOfflineContext: fc.factory, decode: async () => mono(1_000) });
    expect(fc.created?.numChannels).toBe(1);
  });

  it('is stereo when any source is stereo', async () => {
    const edl = edlWith([{ sourceFileId: 's', positionFrames: 0, lenFrames: 1_000 }]);
    const fc = fakeContext();
    await renderEditToWav(edl, resolverFor(['s']), { createOfflineContext: fc.factory, decode: async () => stereo(1_000) });
    expect(fc.created?.numChannels).toBe(2);
  });

  it('is stereo when a segment carries a phase-fix, and inverts only the RIGHT channel', async () => {
    const edl = edlWith([{ sourceFileId: 's', positionFrames: 0, lenFrames: 4, polarityInverted: true }]);
    const fc = fakeContext();
    const src: DecodedAudio = { channels: [new Float32Array([1, 1, 1, 1]), new Float32Array([1, 1, 1, 1])], sampleRate: 48_000 };
    await renderEditToWav(edl, resolverFor(['s']), { createOfflineContext: fc.factory, decode: async () => src });
    expect(fc.created?.numChannels).toBe(2);
    const buf = fc.sources[0].buffer as unknown as { channels: Float32Array[] };
    expect(Array.from(buf.channels[0])).toEqual([1, 1, 1, 1]); // left untouched
    expect(Array.from(buf.channels[1])).toEqual([-1, -1, -1, -1]); // right inverted
  });

  it('applies each track output level as the lane gain', async () => {
    let edl = edlWith([{ sourceFileId: 'm', positionFrames: 0, lenFrames: 1_000 }]);
    edl = { ...edl, tracks: [{ ...edl.tracks[0], outputLevelDb: -6 }] };
    const fc = fakeContext();
    await renderEditToWav(edl, resolverFor(['m']), { createOfflineContext: fc.factory, decode: async () => mono(1_000) });
    // dbToGain(-6) ≈ 0.501
    expect(fc.gains[0].gain.value).toBeCloseTo(10 ** (-6 / 20), 3);
  });

  it('produces a 44-byte-header PCM WAV of the expected byte length', async () => {
    const edl = edlWith([{ sourceFileId: 'm', positionFrames: 0, lenFrames: 1_000 }]);
    const fc = fakeContext();
    const bytes = await renderEditToWav(edl, resolverFor(['m']), { createOfflineContext: fc.factory, decode: async () => mono(1_000) });
    // header(44) + frames(1000) × mono × 2 bytes = 2044
    expect(bytes.byteLength).toBe(44 + 1_000 * 1 * 2);
    expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('RIFF');
  });
});
