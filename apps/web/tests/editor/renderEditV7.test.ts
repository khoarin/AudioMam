import { describe, expect, it } from 'vitest';
import { type Edl, type Segment, newEdit, segmentDbToGain } from '@features/editor/engine/edlModel';
import { renderEditToWav, type SourceResolver } from '@features/editor/engine/renderEdit';
import type { DecodedAudio } from '@features/editor/engine/waveform';

/**
 * Sprint 22 US1 (T010) — export parity: the offline graph applies CURVED fades/crossfades via
 * `setValueCurveAtTime` with the §2 tables (out starts at level and ends at 0; in starts at 0 and
 * ends at level), and linear-only documents NEVER call `setValueCurveAtTime` (zero-regression —
 * the shipped linear-ramp path is untouched).
 */

interface CurveCall { values: Float32Array; when: number; duration: number }

function fakeContext() {
  const curveCalls: CurveCall[] = [];
  const linearRampCalls: Array<{ value: number; endTime: number }> = [];
  let created: { numChannels: number; length: number; sampleRate: number } | null = null;
  const ctx = {
    destination: { id: 'dest' },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime: () => {},
          linearRampToValueAtTime: (value: number, endTime: number) => {
            linearRampCalls.push({ value, endTime });
          },
          setValueCurveAtTime: (values: Float32Array, when: number, duration: number) => {
            curveCalls.push({ values, when, duration });
          },
        },
        connect: () => {},
      };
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
    createBufferSource() {
      return { buffer: null, connect: () => {}, start: () => {} };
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
  return { factory, curveCalls, linearRampCalls };
}

const SR = 48_000;
const mono = (frames: number): DecodedAudio => ({ channels: [new Float32Array(frames).fill(0.5)], sampleRate: SR });
const resolver: SourceResolver = (id) => ({ url: `blob:${id}`, format: 'pcm_wav' });

function seg(id: string, position: number, lenFrames: number, over: Partial<Segment> = {}): Segment {
  return {
    id,
    sourceFileId: `src-${id}`,
    sourceInFrames: 0,
    sourceOutFrames: lenFrames,
    positionFrames: position,
    ...over,
  } as Segment;
}

function edlWith(...segments: Segment[]): Edl {
  const base = newEdit(SR);
  return { ...base, tracks: [{ ...base.tracks[0], segments }] };
}

describe('renderEditToWav — curved automation parity (T010)', () => {
  it('a sinusoidal crossfade renders as complementary setValueCurveAtTime calls', async () => {
    const edl = edlWith(seg('a', 0, 48_000), seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal' }));
    const fc = fakeContext();
    await renderEditToWav(edl, resolver, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    expect(fc.curveCalls).toHaveLength(2);
    const fadeOut = fc.curveCalls.find((c) => c.values[0] > 0.9)!; // starts at level (1) → 0
    const fadeIn = fc.curveCalls.find((c) => c.values[0] < 0.1)!; // starts at 0 → level (1)
    expect(fadeOut.values[fadeOut.values.length - 1]).toBeCloseTo(0, 5);
    expect(fadeIn.values[fadeIn.values.length - 1]).toBeCloseTo(1, 5);
    expect(fadeOut.duration).toBeCloseTo(0.1); // the 4 800-frame overlap
    expect(fadeIn.duration).toBeCloseTo(0.1);
    expect(fadeIn.when).toBeCloseTo(43_200 / SR);
  });

  it('curve tables scale with the segment level', async () => {
    const edl = edlWith(
      seg('a', 0, 48_000, { gainDb: 6 }),
      seg('b', 43_200, 48_000, { crossfadeCurve: 'sinusoidal' }),
    );
    const fc = fakeContext();
    await renderEditToWav(edl, resolver, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    const level = segmentDbToGain(6);
    const fadeOut = fc.curveCalls.find((c) => c.values[0] > 1.5)!; // a's ramp starts at its own level
    expect(fadeOut.values[0]).toBeCloseTo(level, 3);
  });

  it('a logarithmic PLAIN fade uses the curve path too', async () => {
    const edl = edlWith(seg('a', 0, 48_000, { fadeOutFrames: 9_600, fadeOutCurve: 'logarithmic' }));
    const fc = fakeContext();
    await renderEditToWav(edl, resolver, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    expect(fc.curveCalls).toHaveLength(1);
    expect(fc.curveCalls[0].duration).toBeCloseTo(0.2);
  });

  it('ZERO-REGRESSION: linear-only documents never call setValueCurveAtTime', async () => {
    const edl = edlWith(seg('a', 0, 48_000, { fadeInFrames: 4_800, fadeOutFrames: 9_600, gainDb: -3 }));
    const fc = fakeContext();
    await renderEditToWav(edl, resolver, { createOfflineContext: fc.factory, decode: async () => mono(48_000) });
    expect(fc.curveCalls).toHaveLength(0);
    expect(fc.linearRampCalls.length).toBeGreaterThan(0); // the shipped linear ramps still run
  });
});
