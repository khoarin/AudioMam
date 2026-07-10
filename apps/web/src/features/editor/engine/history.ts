/**
 * Pure, generic undo/redo history for the editor (Sprint 16, feature 024).
 *
 * A past/present/future snapshot stack over an immutable value (the `Edl`, which is already produced
 * by structural sharing, so snapshots are cheap). Restores EXACT prior state (Constitution IV,
 * FR-010); unlimited within the session (clarification Q4); `future` is cleared on any new push, and
 * `reset` starts a fresh history on New edit / load (FR-012). No React, no store — unit-tested alone.
 */

export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** Record a new present; the previous present moves onto `past` and `future` is discarded. */
export function pushHistory<T>(history: History<T>, next: T): History<T> {
  if (Object.is(next, history.present)) return history;
  return { past: [...history.past, history.present], present: next, future: [] };
}

export const canUndo = <T>(history: History<T>): boolean => history.past.length > 0;
export const canRedo = <T>(history: History<T>): boolean => history.future.length > 0;

/** Move one step back; the current present moves onto `future`. No-op when there is nothing to undo. */
export function undo<T>(history: History<T>): History<T> {
  if (!canUndo(history)) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

/** Move one step forward; the current present moves onto `past`. No-op when there is nothing to redo. */
export function redo<T>(history: History<T>): History<T> {
  if (!canRedo(history)) return history;
  const [next, ...rest] = history.future;
  return { past: [...history.past, history.present], present: next, future: rest };
}

/** Start a fresh history around `present` (New edit / load — FR-012). */
export function resetHistory<T>(present: T): History<T> {
  return initHistory(present);
}
