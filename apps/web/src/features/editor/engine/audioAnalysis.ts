/**
 * Pure audio analysis for the editor (Sprint 21, feature 031, US3 — research §5).
 *
 * `peakDbOf` scans a decoded source window for its sample peak (max |sample| across all channels)
 * and returns it in dBFS. Pure and dependency-free — unit-tested in isolation; the store's
 * normalize action feeds it the decoded samples via the same resolver `trimSilenceSelection` uses.
 */

/**
 * The sample peak of `[inFrames, outFrames)` across `channels`, in dBFS (0 = full scale). Returns
 * `-Infinity` for pure silence (or an empty window) — normalize treats that as a NO-OP, never a
 * divide-by-zero (FR-008). The window is clamped to the shortest channel.
 */
export function peakDbOf(
  channels: readonly Float32Array[],
  inFrames: number,
  outFrames: number,
): number {
  let peak = 0;
  for (const ch of channels) {
    const start = Math.max(0, Math.round(inFrames));
    const end = Math.min(ch.length, Math.round(outFrames));
    for (let i = start; i < end; i++) {
      const abs = Math.abs(ch[i]);
      if (abs > peak) peak = abs;
    }
  }
  if (peak === 0) return Number.NEGATIVE_INFINITY;
  return 20 * Math.log10(peak);
}
