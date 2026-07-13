/**
 * Pure, framework-free 16-bit PCM WAV encoder for the recording pipeline (Sprint 19, feature 027).
 *
 * Encodes decoded Float32 channel data (as captured from the Web Audio input, `engine/recorder.ts`)
 * into an uncompressed little-endian PCM WAV byte buffer, at the input's own sample rate and channel
 * count — mono in ⇒ mono file, stereo in ⇒ stereo, no up/down-mixing (research §2, "original bytes,
 * no transcode"). No DOM, no Web Audio, no I/O — unit-tested with synthetic buffers (Principle VIII).
 * The produced bytes are read back by the existing `RiffWaveFormatReader` exactly like an import.
 */

/** Bytes per sample for the fixed 16-bit PCM output. */
const BYTES_PER_SAMPLE = 2;
/** PCM format tag in the WAV `fmt ` chunk. */
const PCM_FORMAT = 1;
/** 44-byte canonical WAV header (RIFF + fmt + data). */
export const WAV_HEADER_BYTES = 44;

/** Total byte length of a 16-bit PCM WAV for `frames` × `numChannels` (header + interleaved data). */
export function wavByteLength(frames: number, numChannels: number): number {
  return WAV_HEADER_BYTES + frames * numChannels * BYTES_PER_SAMPLE;
}

/** Clamp a float sample to [-1, 1] and quantize to a signed 16-bit integer. */
function toInt16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  // Asymmetric full-scale: negative uses 0x8000, positive uses 0x7FFF (standard PCM).
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

/**
 * Encode per-channel Float32 PCM into a 16-bit PCM WAV byte buffer.
 *
 * @param channels one Float32Array per channel; every channel MUST have the same length (frame count)
 * @param sampleRate the capture sample rate (Hz), carried verbatim into the header
 * @returns a self-contained WAV file as bytes (header + interleaved little-endian int16 samples)
 */
export function encodeWav(channels: readonly Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  if (channels.length === 0) throw new Error('encodeWav requires at least one channel.');
  if (!Number.isInteger(sampleRate) || sampleRate <= 0)
    throw new Error('encodeWav requires a positive integer sample rate.');
  const numChannels = channels.length;
  const numFrames = channels[0].length;
  for (const ch of channels)
    if (ch.length !== numFrames) throw new Error('encodeWav requires all channels to be the same length.');

  const blockAlign = numChannels * BYTES_PER_SAMPLE;
  const dataBytes = numFrames * blockAlign;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true); // chunk size = 36 + subchunk2 size
  writeAscii(view, 8, 'WAVE');
  // fmt subchunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, PCM_FORMAT, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true); // bits per sample
  // data subchunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  // Interleaved int16 samples (frame-major, channel-minor)
  let offset = WAV_HEADER_BYTES;
  for (let frame = 0; frame < numFrames; frame += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      view.setInt16(offset, toInt16(channels[ch][frame]), true);
      offset += BYTES_PER_SAMPLE;
    }
  }

  return new Uint8Array(buffer);
}
