/**
 * Pure stereo phase-inversion detection for the editor (Sprint 16, feature 024).
 *
 * Detects LEFT/RIGHT inter-channel polarity inversion (FR-018) via a normalized cross-correlation of
 * the two channels: a strongly negative value means the channels are out of phase. Mono (or silent)
 * sources are never flagged — absolute/mono polarity is undetectable without a reference (spec
 * assumption). No Web Audio, no DOM — unit-tested on synthetic buffers (research §5).
 */

/** Default correlation threshold below which L/R is considered inverted (spike-tunable, research §5). */
export const PHASE_INVERSION_THRESHOLD = -0.5;

/**
 * Normalized cross-correlation of two equal-length channels: `Σ(l·r) / √(Σl² · Σr²)`, in [-1, 1].
 * Returns 0 for silent/empty input (no basis to judge phase).
 */
export function channelCorrelation(left: Float32Array, right: Float32Array): number {
  const n = Math.min(left.length, right.length);
  if (n === 0) return 0;
  let dot = 0;
  let ll = 0;
  let rr = 0;
  for (let i = 0; i < n; i++) {
    dot += left[i] * right[i];
    ll += left[i] * left[i];
    rr += right[i] * right[i];
  }
  const denom = Math.sqrt(ll * rr);
  return denom > 0 ? dot / denom : 0;
}

/**
 * True when a stereo source's channels are out of phase (correlation below `threshold`). Requires ≥2
 * channels; mono/empty returns false. Only the first two channels are compared.
 */
export function isPhaseInverted(
  channels: readonly Float32Array[],
  threshold: number = PHASE_INVERSION_THRESHOLD,
): boolean {
  if (channels.length < 2) return false;
  return channelCorrelation(channels[0], channels[1]) < threshold;
}
