import type { StoreApi } from 'zustand';
import type { Edl, SegmentRef } from '../engine/edl';
import { pushHistory } from '../engine/history';
import { captureBlocksTracks } from '../engine/captureGuard';
import { useTransportStore } from '../transportStore';
import type { EditorState } from './types';

export type EditorSet = StoreApi<EditorState>['setState'];
export type EditorGet = StoreApi<EditorState>['getState'];

/** Shared plumbing injected into every action group so they behave exactly as the single-closure store did. */
export interface ActionCtx {
  set: EditorSet;
  get: EditorGet;
  /** Commit a new working edit: record it on the undo stack and mark dirty (FR-010/011). */
  commit: (edl: Edl, extra?: Partial<EditorState>) => void;
  /**
   * Capture guard (spec 030 US3, FR-011/FR-012): while a punch take captures, mutations touching
   * the ARMED track are refused with a localized notice (surfaced by the punch status line);
   * everything else stays live. Returns true when the calling mutation must bail.
   */
  blockedDuringCapture: (trackIndexes: readonly number[]) => boolean;
  refTracks: (refs: readonly SegmentRef[]) => number[];
}

let segmentCounter = 0;
export const newId = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  segmentCounter += 1;
  return `seg-${segmentCounter}`;
};

/**
 * The paste anchor (Sprint 18, amended by spec 030 FR-013): while STOPPED it is the playhead, as
 * Sprint 18 shipped. While PLAYING the playhead is a moving target, so the anchor must be STABLE —
 * the current selection's start when one exists, else the play-start point. Never the live playhead.
 */
export function pasteAnchorFrames(t: {
  status: string;
  playheadFrames: number;
  playStartFrames: number;
  selection: { inFrames: number; outFrames: number } | null;
}): number {
  if (t.status !== 'playing') return t.playheadFrames;
  if (t.selection) return Math.min(t.selection.inFrames, t.selection.outFrames);
  return t.playStartFrames;
}

/** Build the shared action context from the store's `set`/`get` (identical semantics to the pre-split closure). */
export function makeContext(set: EditorSet, get: EditorGet): ActionCtx {
  const commit = (edl: Edl, extra: Partial<EditorState> = {}): void =>
    set((state) => ({ edl, history: pushHistory(state.history, edl), dirty: true, ...extra }));

  const blockedDuringCapture = (trackIndexes: readonly number[]): boolean => {
    const transport = useTransportStore.getState();
    if (!captureBlocksTracks(transport.punchStatus, transport.armedTrackIndex, trackIndexes)) return false;
    transport.setCaptureNotice('editor.punch.armedBusy');
    return true;
  };

  const refTracks = (refs: readonly SegmentRef[]): number[] => refs.map((r) => r.trackIndex);

  return { set, get, commit, blockedDuringCapture, refTracks };
}
