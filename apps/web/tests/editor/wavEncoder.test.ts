import { describe, expect, it } from 'vitest';
import { WAV_HEADER_BYTES, encodeWav } from '@features/editor/engine/wavEncoder';

/**
 * Sprint 19 (feature 027) T004 — pure 16-bit PCM WAV encoder. Written first (Principle VIII):
 * header fields, mono + stereo interleave, sample clamping, and a manual round-trip that re-reads
 * the int16 samples without any DOM/Web-Audio.
 */

const ascii = (view: DataView, offset: number, len: number): string =>
  Array.from({ length: len }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join('');

describe('encodeWav', () => {
  it('writes a canonical 44-byte PCM WAV header for a mono buffer', () => {
    const bytes = encodeWav([new Float32Array([0, 0.5, -0.5, 1])], 48_000);
    const view = new DataView(bytes.buffer);

    expect(ascii(view, 0, 4)).toBe('RIFF');
    expect(ascii(view, 8, 4)).toBe('WAVE');
    expect(ascii(view, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // PCM fmt size
    expect(view.getUint16(20, true)).toBe(1); // PCM tag
    expect(view.getUint16(22, true)).toBe(1); // channels
    expect(view.getUint32(24, true)).toBe(48_000); // sample rate
    expect(view.getUint16(32, true)).toBe(2); // block align (1ch * 2 bytes)
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(ascii(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(4 * 2); // 4 frames * 2 bytes
    expect(bytes.length).toBe(WAV_HEADER_BYTES + 8);
  });

  it('interleaves stereo channels frame-major and reports the right block align', () => {
    const left = new Float32Array([0, 1]);
    const right = new Float32Array([-1, 0]);
    const bytes = encodeWav([left, right], 44_100);
    const view = new DataView(bytes.buffer);

    expect(view.getUint16(22, true)).toBe(2); // channels
    expect(view.getUint16(32, true)).toBe(4); // block align (2ch * 2 bytes)
    expect(view.getUint32(24, true)).toBe(44_100);
    expect(view.getUint32(28, true)).toBe(44_100 * 4); // byte rate

    // Frame 0: L=0, R=-1(0x8000); Frame 1: L=1(0x7FFF), R=0
    const o = WAV_HEADER_BYTES;
    expect(view.getInt16(o, true)).toBe(0);
    expect(view.getInt16(o + 2, true)).toBe(-0x8000);
    expect(view.getInt16(o + 4, true)).toBe(0x7fff);
    expect(view.getInt16(o + 6, true)).toBe(0);
  });

  it('clamps out-of-range samples to full scale', () => {
    const bytes = encodeWav([new Float32Array([2, -2])], 48_000);
    const view = new DataView(bytes.buffer);
    expect(view.getInt16(WAV_HEADER_BYTES, true)).toBe(0x7fff); // +2 → +1.0
    expect(view.getInt16(WAV_HEADER_BYTES + 2, true)).toBe(-0x8000); // -2 → -1.0
  });

  it('round-trips a mono ramp back to ~equal float samples', () => {
    const input = new Float32Array([0, 0.25, 0.5, 0.75, -0.25, -0.5]);
    const bytes = encodeWav([input], 48_000);
    const view = new DataView(bytes.buffer);

    const decoded: number[] = [];
    for (let i = 0; i < input.length; i += 1) {
      const s = view.getInt16(WAV_HEADER_BYTES + i * 2, true);
      decoded.push(s < 0 ? s / 0x8000 : s / 0x7fff);
    }
    for (let i = 0; i < input.length; i += 1) expect(decoded[i]).toBeCloseTo(input[i], 3);
  });

  it('rejects mismatched channel lengths and an empty channel list', () => {
    expect(() => encodeWav([new Float32Array([0, 1]), new Float32Array([0])], 48_000)).toThrow();
    expect(() => encodeWav([], 48_000)).toThrow();
    expect(() => encodeWav([new Float32Array([0])], 0)).toThrow();
  });
});
