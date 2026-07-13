import { describe, expect, it } from 'vitest';
import { MAX_TAKE_BYTES, exceedsTakeLimit, mergeChunks, recordCompensationFrames } from '@features/editor/engine/recorder';
import { wavByteLength } from '@features/editor/engine/wavEncoder';
import { mapInputError } from '@features/editor/platform';

/**
 * Sprint 19 (feature 027) T021 — the pure, DOM-free parts of the capture layer: chunk assembly
 * (`mergeChunks`) and input-error classification (`mapInputError`). The Web-Audio node wiring in
 * `createRecorder` is browser-verified (T001 spike); these are the unit-testable seams (Principle VIII).
 */

describe('mergeChunks', () => {
  it('concatenates per-channel chunks into contiguous buffers', () => {
    const chunks = [
      [new Float32Array([1, 2]), new Float32Array([-1, -2])], // block 0: L, R
      [new Float32Array([3]), new Float32Array([-3])], // block 1: L, R
    ];
    const [left, right] = mergeChunks(chunks, 2);
    expect(Array.from(left)).toEqual([1, 2, 3]);
    expect(Array.from(right)).toEqual([-1, -2, -3]);
  });

  it('handles a single channel and empty capture', () => {
    expect(Array.from(mergeChunks([[new Float32Array([5, 6])]], 1)[0])).toEqual([5, 6]);
    expect(mergeChunks([], 1)[0].length).toBe(0);
  });
});

describe('mapInputError', () => {
  it('classifies permission denials, missing devices, and other failures', () => {
    expect(mapInputError({ name: 'NotAllowedError' })).toBe('denied');
    expect(mapInputError({ name: 'SecurityError' })).toBe('denied');
    expect(mapInputError({ name: 'NotFoundError' })).toBe('no-device');
    expect(mapInputError({ name: 'OverconstrainedError' })).toBe('no-device');
    expect(mapInputError({ name: 'AbortError' })).toBe('unavailable');
    expect(mapInputError(null)).toBe('unavailable');
  });
});

describe('take size limit (FR-004)', () => {
  it('wavByteLength is header + interleaved 16-bit data', () => {
    expect(wavByteLength(0, 1)).toBe(44);
    expect(wavByteLength(100, 2)).toBe(44 + 100 * 2 * 2);
  });

  it('exceedsTakeLimit trips only strictly past the byte cap', () => {
    expect(exceedsTakeLimit(48_000, 1)).toBe(false); // ~1 s of mono — nowhere near the cap
    const framesAtCap = (MAX_TAKE_BYTES - 44) / 2; // mono frames that exactly fill the cap
    expect(exceedsTakeLimit(framesAtCap, 1)).toBe(false); // exactly at the limit is allowed
    expect(exceedsTakeLimit(framesAtCap + 1, 1)).toBe(true); // one frame over → stop
  });
});

describe('recordCompensationFrames (T001 spike offset)', () => {
  it('converts the compensation seconds to frames, defaulting to 0 until measured', () => {
    expect(recordCompensationFrames(48_000)).toBe(0); // RECORD_COMPENSATION_SECONDS default = 0
    expect(recordCompensationFrames(48_000, 0.01)).toBe(480); // 10 ms @ 48 kHz
    expect(recordCompensationFrames(44_100, 0.02)).toBe(882); // 20 ms @ 44.1 kHz
    expect(recordCompensationFrames(48_000, -1)).toBe(0); // never negative
  });
});
