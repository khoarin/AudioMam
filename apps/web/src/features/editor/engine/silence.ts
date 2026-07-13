/**
 * Pure silence detection for trim-silence (Sprint 18, feature 026, US3).
 *
 * Given decoded PCM channels for a segment window, find the first and last audible frame — where the
 * per-frame peak magnitude across channels rises above a fixed threshold. Leading/trailing silence
 * only (internal silence is out of scope). No React, no Web Audio — unit-tested with synthetic
 * buffers (research §3). The store feeds this the already-decoded samples; `applyTrimSilence`
 * (edlModel) turns the returned bounds into new source in/out offsets.
 */

/** Fixed silence threshold in dBFS (clarified): audio below this is treated as silence. */
export const SILENCE_THRESHOLD_DB = -60;

/** The audible window within a segment: [firstAudibleFrame, lastAudibleFrame) (last exclusive). */
export interface SilenceBounds {
  readonly firstAudibleFrame: number;
  readonly lastAudibleFrame: number;
}

/** Convert a dBFS threshold to a linear amplitude (−60 dBFS ≈ 0.001). */
export function thresholdToAmplitude(thresholdDb: number): number {
  return 10 ** (thresholdDb / 20);
}

/**
 * Scan the given channels for the audible window, treating frames whose peak magnitude (max |sample|
 * across channels) is below `thresholdDb` as silence. Returns `null` when the whole window is silent
 * (nothing to trim to — the caller leaves the segment as a no-op). Frames are indexed within the
 * supplied window (0-based).
 */
export function scanSilenceBounds(
  channels: readonly Float32Array[],
  thresholdDb: number = SILENCE_THRESHOLD_DB,
): SilenceBounds | null {
  const frames = channels.length > 0 ? channels[0].length : 0;
  if (frames === 0) return null;
  const amp = thresholdToAmplitude(thresholdDb);

  const audibleAt = (i: number): boolean => {
    let peak = 0;
    for (const ch of channels) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
    return peak >= amp;
  };

  let first = 0;
  while (first < frames && !audibleAt(first)) first++;
  if (first === frames) return null; // entirely silent

  let last = frames; // exclusive
  while (last > first && !audibleAt(last - 1)) last--;

  return { firstAudibleFrame: first, lastAudibleFrame: last };
}
