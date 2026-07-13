import type { MediaFormat } from '@lib/apiClient';

/**
 * Waveform decode + peak computation for the editor (Sprint 15, feature 023).
 *
 * `computePeaks` is PURE and unit-tested: it reduces decoded PCM to min/max amplitude buckets that
 * the canvas renderer draws as a mirrored waveform (research §1/§9). `decodeToChannels` is the
 * browser-only decode step, reusing the proven Sprint-9 preview path (native `decodeAudioData` for
 * PCM WAV/BWF, `mpg123-decoder` WASM for MPEG-1 Layer II). The heavy work runs off the main thread
 * in `waveformWorker.ts` (SC-006).
 */

export interface Peaks {
  /** Per-bucket minimum sample value (≤ 0), length === `length`. */
  readonly min: Float32Array;
  /** Per-bucket maximum sample value (≥ 0), length === `length`. */
  readonly max: Float32Array;
  /** Per-bucket RMS (root-mean-square) level (≥ 0), length === `length`. */
  readonly rms: Float32Array;
  readonly length: number;
}

export interface DecodedAudio {
  /** One Float32Array per channel. */
  readonly channels: Float32Array[];
  readonly sampleRate: number;
}

/**
 * Reduce decoded PCM to `bucketCount` min/max pairs (channels mixed down to mono by averaging).
 * Deterministic and allocation-bounded; the bucket count is clamped to the available frames so a
 * short source never produces empty buckets.
 */
interface BucketStat {
  min: number;
  max: number;
  rms: number;
}

/** Reduce one frame range to its min, max, and RMS (channels mixed down to mono by averaging). */
function reduceBucket(
  channels: readonly Float32Array[],
  channelCount: number,
  start: number,
  end: number,
): BucketStat {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let sumSquares = 0;
  for (let i = start; i < end; i++) {
    let sample = 0;
    for (let c = 0; c < channelCount; c++) sample += channels[c][i];
    sample /= channelCount;
    if (sample < lo) lo = sample;
    if (sample > hi) hi = sample;
    sumSquares += sample * sample;
  }
  if (lo === Number.POSITIVE_INFINITY) return { min: 0, max: 0, rms: 0 };
  const count = end - start;
  return { min: Math.min(0, lo), max: Math.max(0, hi), rms: count > 0 ? Math.sqrt(sumSquares / count) : 0 };
}

export function computePeaks(channels: readonly Float32Array[], bucketCount: number): Peaks {
  const frameCount = channels.length > 0 ? channels[0].length : 0;
  const requested = Math.max(1, Math.floor(bucketCount) || 1);
  const buckets = frameCount > 0 ? Math.min(requested, frameCount) : requested;
  const min = new Float32Array(buckets);
  const max = new Float32Array(buckets);
  const rms = new Float32Array(buckets);
  if (frameCount === 0 || channels.length === 0) return { min, max, rms, length: buckets };

  const framesPerBucket = frameCount / buckets;
  const channelCount = channels.length;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * framesPerBucket);
    const end = b === buckets - 1 ? frameCount : Math.floor((b + 1) * framesPerBucket);
    const stat = reduceBucket(channels, channelCount, start, end);
    min[b] = stat.min;
    max[b] = stat.max;
    rms[b] = stat.rms;
  }
  return { min, max, rms, length: buckets };
}

/**
 * Decode a source's stored bytes to per-channel PCM in the browser (reuses the Sprint-9 approach).
 * Not unit-tested (needs Web Audio / WASM); exercised by the perf spike and manual scenarios.
 */
export async function decodeToChannels(url: string, format: MediaFormat): Promise<DecodedAudio> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`media fetch failed (${response.status})`);
  const bytes = await response.arrayBuffer();

  if (format === 'mpeg1_layer2') {
    const { MPEGDecoder } = await import('mpg123-decoder');
    const decoder = new MPEGDecoder();
    await decoder.ready;
    const { channelData, sampleRate } = decoder.decode(new Uint8Array(bytes));
    decoder.free();
    return { channels: channelData as Float32Array[], sampleRate };
  }

  const AudioCtor: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new AudioCtor();
  try {
    const buffer = await context.decodeAudioData(bytes);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    return { channels, sampleRate: buffer.sampleRate };
  } finally {
    void context.close();
  }
}
