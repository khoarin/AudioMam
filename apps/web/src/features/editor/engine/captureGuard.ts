import type { PunchStatus } from '../transportStore';

/**
 * Pure capture-guard predicate (Sprint 20, feature 030 — US3, FR-011/FR-012). While a punch take
 * captures, mutations that touch the ARMED track are refused (delete/move/trim/split/paste-onto,
 * drops, removing the lane) — the in-flight capture must never be edited under. Everything else
 * stays live: copy anywhere, other-track edits, save, search, undo/redo of committed history
 * (FR-010; the armed-track-altering undo edge is re-validated at keep, spec edge cases).
 */

/** Is a punch capture in flight? (armed/review are NOT capturing — edits there are free.) */
export function isCaptureActive(status: PunchStatus): boolean {
  return status === 'preroll' || status === 'recording' || status === 'postroll';
}

/**
 * Should a mutation touching `trackIndexes` be blocked right now? Blocked iff a capture is active
 * AND any touched lane is the armed one.
 */
export function captureBlocksTracks(
  status: PunchStatus,
  armedTrackIndex: number | null,
  trackIndexes: readonly number[],
): boolean {
  if (!isCaptureActive(status) || armedTrackIndex === null) return false;
  return trackIndexes.includes(armedTrackIndex);
}
