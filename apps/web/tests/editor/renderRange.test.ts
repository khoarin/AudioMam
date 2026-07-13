import { describe, expect, it, vi } from 'vitest';
import { newEdit, segmentDbToGain, type Edl, type Segment } from '@features/editor/engine/edlModel';
import {
  renderRange,
  renderSegment,
  EmptyEditError,
  ExportTooLargeError,
  type SourceResolver,
} from '@features/editor/engine/renderEdit';
import type { DecodedAudio } from '@features/editor/engine/waveform';

/**
 * Sprint 22 (T003) — range/segment render: `renderRange` produces a frame-exact ALL-TRACKS mixdown
 * of a time span (clarification Q9 — everything audible in the span, per-track levels applied, gaps
 * silent), with an optional segment-id filter for the US2 merge render; `renderSegment` renders one
 * segment SOLO with its own processing/fades only (a boundary crossfade with a neighbour is NOT
 * included — data-model §3). Both share the schedule-driven offline graph and the 2 GiB cap.
 */

// ---- Minimal fake OfflineAudioContext (renderEdit.test.ts conventions + gain automation). ----
interface FakeGain {
  gain: {
    value: number;
    setValueAtTime: (v: number, t: number) => void;
    linearRampToValueAtTime: (v: number, t: number) => void;
    setValueCurveAtTime: (c: Float32Array, t: number, d: number) => void;
  };
  connect: (t: unknown) => void;
}
interface FakeSource {
  buffer: unknown;
  when?: number;
  offset?: number;
  duration?: number;
  connect: (t: unknown) => void;
  start: (w: number, o: number, d: number) => void;
}

function fakeContext() {
  const gains: FakeGain[] = [];
  const sources: FakeSource[] = [];
  let created: { numChannels: number; length: number; sampleRate: number } | null = null;
  const ctx = {
    destination: { id: 'dest' },
    createGain(): FakeGain {
      const g: FakeGain = {
        gain: {
          value: 1,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          setValueCurveAtTime: () => {},
        },
        connect: () => {},
      };
      gains.push(g);
      return g;
    },
    createBuffer(numberOfChannels: number, length: number, _sr: number) {
      const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
      return {
        channels,
        copyToChannel(data: Float32Array, i: number) {
          channels[i] = new Float32Array(data);
        },
      };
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
    async startRendering() {
      const { numChannels, length } = created!;
      const data = Array.from({ length: numChannels }, () => new Float32Array(length));
      return { numberOfChannels: numChannels, length, getChannelData: (i: number) => data[i] };
    },
  };
  const factory = (numChannels: number, length: number, sampleRate: number) => {
    created = { numChannels, length, sampleRate };
    return ctx as unknown as OfflineAudioContext;
  };
  return { factory, gains, sources, get created() { return created; } };
}

const mono = (frames: number): DecodedAudio => ({ channels: [new Float32Array(frames).fill(0.5)], sampleRate: 48_000 });
const resolverFor = (ids: string[]): SourceResolver => (id) => (ids.includes(id) ? { url: `blob:${id}`, format: 'pcm_wav' } : null);

/** Build an EDL with explicit segments per track (index = array position). */
function edlWithTracks(tracks: Array<{ outputLevelDb?: number; segments: Array<Partial<Segment> & { id: string; sourceFileId: string; positionFrames: number; lenFrames: number }> }>): Edl {
  const base = newEdit(48_000);
  return {
    ...base,
    tracks: tracks.map((t, index) => ({
      id: `track-${index}`,
      index,
      outputLevelDb: t.outputLevelDb ?? 0,
      inputLevelDb: 0,
      segments: t.segments.map((s) => {
        const { lenFrames, ...rest } = s;
        return {
          sourceInFrames: 0,
          sourceOutFrames: lenFrames,
          ...rest,
        } as Segment;
      }),
    })),
  };
}

describe('renderRange — frame-exact all-tracks mixdown of a span (T003)', () => {
  it('spans exactly [start, end) and schedules content relative to the range start', async () => {
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 24_000, lenFrames: 1_000 }] }]);
    const fc = fakeContext();
    await renderRange(edl, resolverFor(['src']), { startFrames: 12_000, endFrames: 36_000 }, { createOfflineContext: fc.factory, decode: async () => mono(25_000) });
    expect(fc.created?.length).toBe(24_000); // frame-exact: 36000 − 12000
    expect(fc.sources[0].when).toBeCloseTo((24_000 - 12_000) / 48_000); // 0.25 s into the span
  });

  it('mixes ALL tracks in the span with each lane at its output level (clarification Q9)', async () => {
    const edl = edlWithTracks([
      { outputLevelDb: 0, segments: [{ id: 'a', sourceFileId: 's1', positionFrames: 0, lenFrames: 48_000 }] },
      { outputLevelDb: -6, segments: [{ id: 'b', sourceFileId: 's2', positionFrames: 12_000, lenFrames: 12_000 }] },
    ]);
    const fc = fakeContext();
    await renderRange(edl, resolverFor(['s1', 's2']), { startFrames: 0, endFrames: 48_000 }, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    expect(fc.sources.length).toBe(2); // both tracks contribute — not only "selected" segments
    const laneValues = fc.gains.map((g) => g.gain.value);
    expect(laneValues).toContain(1);
    expect(laneValues.some((v) => Math.abs(v - 10 ** (-6 / 20)) < 1e-3)).toBe(true);
  });

  it('trims a segment straddling the range start (mid-segment source offset)', async () => {
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 0, lenFrames: 48_000 }] }]);
    const fc = fakeContext();
    await renderRange(edl, resolverFor(['src']), { startFrames: 24_000, endFrames: 48_000 }, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    expect(fc.sources[0].when).toBeCloseTo(0); // starts at the span start
    expect(fc.sources[0].offset).toBeCloseTo(0.5); // source advanced by the trimmed 24 000 frames
  });

  it('includes only the listed segments when a segmentIds filter is given (US2 merge render)', async () => {
    const edl = edlWithTracks([
      { segments: [
        { id: 'keep', sourceFileId: 's1', positionFrames: 0, lenFrames: 12_000 },
        { id: 'skip', sourceFileId: 's2', positionFrames: 24_000, lenFrames: 12_000 },
      ] },
    ]);
    const fc = fakeContext();
    await renderRange(
      edl,
      resolverFor(['s1', 's2']),
      { startFrames: 0, endFrames: 36_000, segmentIds: ['keep'] },
      { createOfflineContext: fc.factory, decode: async () => mono(12_000) },
    );
    expect(fc.sources.length).toBe(1);
  });

  it('refuses a span with nothing audible in it', async () => {
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 0, lenFrames: 1_000 }] }]);
    const { factory } = fakeContext();
    await expect(
      renderRange(edl, resolverFor(['src']), { startFrames: 10_000, endFrames: 20_000 }, { createOfflineContext: factory, decode: async () => mono(1_000) }),
    ).rejects.toBeInstanceOf(EmptyEditError);
  });

  it('refuses a degenerate (empty/inverted) range', async () => {
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 0, lenFrames: 1_000 }] }]);
    const { factory } = fakeContext();
    await expect(
      renderRange(edl, resolverFor(['src']), { startFrames: 500, endFrames: 500 }, { createOfflineContext: factory, decode: async () => mono(1_000) }),
    ).rejects.toBeInstanceOf(EmptyEditError);
  });

  it('refuses before decoding when the RANGE would exceed the 2 GiB cap', async () => {
    const huge = 1_100_000_000; // × 2 bytes ≈ 2.2 GiB mono
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 0, lenFrames: huge }] }]);
    const fc = fakeContext();
    const decode = vi.fn(async () => mono(8));
    await expect(
      renderRange(edl, resolverFor(['src']), { startFrames: 0, endFrames: huge }, { createOfflineContext: fc.factory, decode }),
    ).rejects.toBeInstanceOf(ExportTooLargeError);
    expect(fc.created).toBeNull();
    expect(decode).not.toHaveBeenCalled();
  });
});

describe('renderSegment — one segment solo with its own processing (T003)', () => {
  it('renders exactly the segment span with the segment gain applied and no neighbours', async () => {
    const edl = edlWithTracks([
      { segments: [
        { id: 'left', sourceFileId: 's1', positionFrames: 0, lenFrames: 24_000 },
        { id: 'target', sourceFileId: 's2', positionFrames: 24_000, lenFrames: 12_000, gainDb: 6 },
      ] },
    ]);
    const fc = fakeContext();
    await renderSegment(edl, resolverFor(['s1', 's2']), 0, 'target', { createOfflineContext: fc.factory, decode: async () => mono(12_000) });
    expect(fc.created?.length).toBe(12_000); // exactly the segment, not the timeline
    expect(fc.sources.length).toBe(1); // solo — the neighbour is not rendered
    expect(fc.sources[0].when).toBeCloseTo(0);
    // Its own processing IS applied: a per-segment gain node at segmentDbToGain(6).
    expect(fc.gains.some((g) => Math.abs(g.gain.value - segmentDbToGain(6)) < 1e-3)).toBe(true);
  });

  it('strips a boundary crossfade — solo render carries no neighbour-facing ramp', async () => {
    // Constructed directly (no parse): target carries a crossfadeCurve toward its predecessor.
    const edl = edlWithTracks([
      { segments: [
        { id: 'prev', sourceFileId: 's1', positionFrames: 0, lenFrames: 24_000 },
        { id: 'target', sourceFileId: 's2', positionFrames: 20_000, lenFrames: 12_000, crossfadeCurve: 'sinusoidal' } as Partial<Segment> & { id: string; sourceFileId: string; positionFrames: number; lenFrames: number },
      ] },
    ]);
    const fc = fakeContext();
    await renderSegment(edl, resolverFor(['s1', 's2']), 0, 'target', { createOfflineContext: fc.factory, decode: async () => mono(12_000) });
    expect(fc.sources.length).toBe(1);
    expect(fc.created?.length).toBe(12_000);
    // Unprocessed solo segment (no gain/pan/fade of its own) connects straight — no gain automation
    // beyond the lane gain, i.e. exactly one gain node (the lane) at unity.
    expect(fc.gains.length).toBe(1);
    expect(fc.gains[0].gain.value).toBe(1);
  });

  it('refuses a missing segment', async () => {
    const edl = edlWithTracks([{ segments: [{ id: 'a', sourceFileId: 'src', positionFrames: 0, lenFrames: 1_000 }] }]);
    const { factory } = fakeContext();
    await expect(
      renderSegment(edl, resolverFor(['src']), 0, 'nope', { createOfflineContext: factory, decode: async () => mono(1_000) }),
    ).rejects.toBeInstanceOf(EmptyEditError);
  });
});
