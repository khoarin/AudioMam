import { create } from 'zustand';

/**
 * Runtime transport / view state for the editor (Sprint 16, feature 024).
 *
 * This is deliberately SEPARATE from `editorStore` (which owns the edit + undo history): playback,
 * playhead, selection, zoom, and track-height are view concerns that are NEVER persisted into the
 * EDL envelope (data-model §4) and MUST NOT dirty the edit or land on the undo stack (FR-013).
 */

export type TransportStatus = 'stopped' | 'playing' | 'paused';
export type PlaybackRate = 1 | 2;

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
  /** Return to a stopped, home state (used on New edit / load). */
  reset: () => void;
}

export const useTransportStore = create<TransportState>((set) => ({
  status: 'stopped',
  playheadFrames: 0,
  playStartFrames: 0,
  rate: 1,
  selection: null,
  pxPerSecond: DEFAULT_PX_PER_SECOND,
  expandedTrackIndex: null,
  activeTrackIndex: 0,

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
  reset: () =>
    set({ status: 'stopped', playheadFrames: 0, playStartFrames: 0, selection: null, activeTrackIndex: 0 }),
}));
