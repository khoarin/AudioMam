import { create } from 'zustand';
import { type Edl, regionHasLockedSegment } from './engine/edlModel';

/**
 * Runtime transport / view state for the editor (Sprint 16, feature 024).
 *
 * This is deliberately SEPARATE from `editorStore` (which owns the edit + undo history): playback,
 * playhead, selection, zoom, and track-height are view concerns that are NEVER persisted into the
 * EDL envelope (data-model §4) and MUST NOT dirty the edit or land on the undo stack (FR-013).
 * Sprint 20 adds the PUNCH state here for the same reason: the armed track, the pending in/out
 * points, and the punch status are view/runtime state — the only undoable punch artifact is the
 * keep-commit in `editorStore` (spec 030, FR-001/FR-005).
 */

export type TransportStatus = 'stopped' | 'playing' | 'paused';
export type PlaybackRate = 1 | 2;

/** The punch lifecycle (spec 030 data-model §1.1): armed → pre-roll → capture → post-roll → review. */
export type PunchStatus = 'idle' | 'armed' | 'preroll' | 'recording' | 'postroll' | 'review';

/** A sample-accurate timeline selection (in/out frames) for play-around auditioning (FR-014). */
export interface Selection {
  inFrames: number;
  outFrames: number;
}

/** Default horizontal scale (CSS px per timeline second); zoom multiplies this (research §6). */
export const DEFAULT_PX_PER_SECOND = 50;

interface TransportState {
  status: TransportStatus;
  /** Current playhead position in project sample frames (FR-002). */
  playheadFrames: number;
  /** Where the current playback last started — Stop returns the playhead here (clarification Q2). */
  playStartFrames: number;
  /** Playback speed: 1× (normal) or 2× (fast) (FR-005). */
  rate: PlaybackRate;
  /** Active selection, or null (FR-014). */
  selection: Selection | null;
  /** Zoom scale, CSS px per second (FR-007). */
  pxPerSecond: number;
  /** Index of the expanded/focused track, or null for default equal heights (FR-017). */
  expandedTrackIndex: number | null;
  /** The active (focused) lane — target for keyboard add/delete and non-drag bring-in (FR-025). */
  activeTrackIndex: number;
  /** The record-armed lane, or null — EXACTLY ONE at a time (spec 030, FR-001/FR-012). */
  armedTrackIndex: number | null;
  /** Pending punch in-point (project frames), or null. Set at the playhead; re-set on re-invoke. */
  punchInFrames: number | null;
  /** Pending punch out-point (project frames), or null. */
  punchOutFrames: number | null;
  /** The punch lifecycle state — driven by `armPunch` and the punch session (spec 030). */
  punchStatus: PunchStatus;
  /** i18n key of a capture-guard refusal notice ("that track is recording"), or null (FR-011/012). */
  captureNotice: string | null;

  setStatus: (status: TransportStatus) => void;
  setPlayhead: (frames: number) => void;
  /** Seek: move the playhead and make it the new play-start point (FR-004, clarification Q2). */
  seek: (frames: number) => void;
  setRate: (rate: PlaybackRate) => void;
  setSelection: (selection: Selection | null) => void;
  setPxPerSecond: (pxPerSecond: number) => void;
  toggleExpandedTrack: (index: number) => void;
  resetTrackHeights: () => void;
  /** Set the active (focused) lane; clamped to ≥ 0 (FR-025). */
  setActiveTrack: (index: number) => void;
  /** Arm a lane for punch recording — exactly one; arming another disarms the previous (FR-001). */
  armTrack: (index: number) => void;
  /** Disarm the armed lane, clearing the pending punch points (FR-001, clarified). */
  disarmTrack: () => void;
  /** Drop the punch in-point at the current playhead (no-op unless a track is armed — FR-001). */
  setPunchIn: () => void;
  /** Drop the punch out-point at the current playhead (no-op unless a track is armed — FR-001). */
  setPunchOut: () => void;
  /** Clear the pending punch points (kept for retry across keep/discard; cleared on disarm). */
  clearPunchPoints: () => void;
  /** Set both punch points explicitly (sentence re-record derives them from the selection —
   * spec 030 US2, FR-008). No-op unless a track is armed, like the playhead setters. */
  setPunchRegion: (inFrames: number, outFrames: number) => void;
  /** The normalized punch region (earlier point = in), or null when missing/zero-length (FR-001). */
  punchRegion: () => { inFrames: number; outFrames: number } | null;
  /**
   * Gate + arm the punch (FR-001/FR-006): requires an armed track, both points, a non-zero span,
   * and no locked segment overlapping the region on the armed track. Returns whether it armed.
   */
  armPunch: (edl: Edl) => boolean;
  /** Advance the punch lifecycle (driven by the punch session). Clears any refusal notice. */
  setPunchStatus: (status: PunchStatus) => void;
  /** Surface (or clear) a capture-guard refusal notice — shown by the punch status line. */
  setCaptureNotice: (noticeKey: string | null) => void;
  /** Return to a stopped, home state (used on New edit / load). */
  reset: () => void;
}

export const useTransportStore = create<TransportState>((set, get) => ({
  status: 'stopped',
  playheadFrames: 0,
  playStartFrames: 0,
  rate: 1,
  selection: null,
  pxPerSecond: DEFAULT_PX_PER_SECOND,
  expandedTrackIndex: null,
  activeTrackIndex: 0,
  armedTrackIndex: null,
  punchInFrames: null,
  punchOutFrames: null,
  punchStatus: 'idle',
  captureNotice: null,

  setStatus: (status) => set({ status }),
  setPlayhead: (playheadFrames) => set({ playheadFrames: Math.max(0, Math.round(playheadFrames)) }),
  seek: (frames) => {
    const playheadFrames = Math.max(0, Math.round(frames));
    set({ playheadFrames, playStartFrames: playheadFrames });
  },
  setRate: (rate) => set({ rate }),
  setSelection: (selection) => set({ selection }),
  setPxPerSecond: (pxPerSecond) => set({ pxPerSecond: Math.max(1, pxPerSecond) }),
  toggleExpandedTrack: (index) =>
    set((state) => ({ expandedTrackIndex: state.expandedTrackIndex === index ? null : index })),
  resetTrackHeights: () => set({ expandedTrackIndex: null }),
  setActiveTrack: (index) => set({ activeTrackIndex: Math.max(0, Math.round(index)) }),

  armTrack: (index) => set({ armedTrackIndex: Math.max(0, Math.round(index)) }),
  disarmTrack: () =>
    set({ armedTrackIndex: null, punchInFrames: null, punchOutFrames: null, punchStatus: 'idle', captureNotice: null }),
  setPunchIn: () =>
    set((state) => (state.armedTrackIndex === null ? state : { punchInFrames: state.playheadFrames })),
  setPunchOut: () =>
    set((state) => (state.armedTrackIndex === null ? state : { punchOutFrames: state.playheadFrames })),
  clearPunchPoints: () => set({ punchInFrames: null, punchOutFrames: null }),
  setPunchRegion: (inFrames, outFrames) =>
    set((state) =>
      state.armedTrackIndex === null
        ? state
        : { punchInFrames: Math.max(0, Math.round(inFrames)), punchOutFrames: Math.max(0, Math.round(outFrames)) },
    ),

  punchRegion: () => {
    const { punchInFrames, punchOutFrames } = get();
    if (punchInFrames === null || punchOutFrames === null) return null;
    const inFrames = Math.min(punchInFrames, punchOutFrames);
    const outFrames = Math.max(punchInFrames, punchOutFrames);
    return outFrames > inFrames ? { inFrames, outFrames } : null; // zero-length ⇒ invalid (FR-001)
  },

  armPunch: (edl) => {
    const { armedTrackIndex } = get();
    const region = get().punchRegion();
    if (armedTrackIndex === null || region === null) return false;
    if (regionHasLockedSegment(edl, armedTrackIndex, { inFrames: region.inFrames, endFrames: region.outFrames }))
      return false; // locked overlap refuses the whole punch (FR-006)
    set({ punchStatus: 'armed' });
    return true;
  },

  setPunchStatus: (punchStatus) => set({ punchStatus, captureNotice: null }),

  setCaptureNotice: (captureNotice) => set({ captureNotice }),

  reset: () =>
    set({
      status: 'stopped',
      playheadFrames: 0,
      playStartFrames: 0,
      selection: null,
      activeTrackIndex: 0,
      armedTrackIndex: null,
      punchInFrames: null,
      punchOutFrames: null,
      punchStatus: 'idle',
      captureNotice: null,
    }),
}));
