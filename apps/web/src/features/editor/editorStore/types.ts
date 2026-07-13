import type { Edl, FadeCurve, MergeExtent, SegmentColor, SegmentRef } from '../engine/edl';
import type { History } from '../engine/history';
import type { EdlDocument } from '../editorSchemas';
import type { Peaks } from '../engine/waveform';
import type { MediaFormat } from '@lib/api';

/** The minimal source facts the editor needs to place a whole-file segment (from `MediaInfo`). */
export interface EditorSource {
  id: string;
  durationMs: number;
  sampleRateHz: number;
  /** Human-readable label for the segment (the file name); falls back to the id. */
  name?: string;
  format?: MediaFormat;
  channels?: number;
}

/** A kept PUNCH take (spec 030): the saved source + the armed track + the span it replaces. */
export interface PunchKeep {
  /** The punch take's catalog file, now a resolvable EDL source (from the import response). */
  source: EditorSource;
  /** The armed track whose region the take replaces. */
  trackIndex: number;
  /** The actually-recorded timeline span: in→out, or in→stop on an early stop (FR-007). */
  span: { inFrames: number; endFrames: number };
  /** The trimmed take's frame length (caps the placed segment at the recorded audio). */
  takeLengthFrames: number;
}

/** A kept recorded take (spec 028): the saved source + which track it appends to + its markers. */
export interface RecordedTake {
  /** The recorded catalog file, now a resolvable EDL source (from the attach response). */
  source: EditorSource;
  /** The target track — the take is appended after this track's last existing segment (spec 028). */
  trackIndex: number;
  /** Marker offsets in frames from the take's start (converted to source-frame points on keep). */
  markerOffsets: readonly number[];
}

/** Display-only technical facts about a segment's source, for the EDL-style clip readout (FR-002). */
export interface SourceInfo {
  name: string;
  format?: MediaFormat;
  sampleRateHz?: number;
  channels?: number;
  durationMs?: number;
}

export interface LoadOptions {
  id: string;
  name: string;
  unresolvedSourceIds: string[];
  /** The virtual EDL catalog file this edit was opened from (feature 032 US4) — Save re-saves it
   * in place; null/absent for private saved edits and fresh edits. */
  virtualFileId?: string | null;
  /** Display labels for the resolved sources, keyed by source id. */
  sourceNames?: Record<string, string>;
  /** Technical info for the resolved sources, keyed by source id. */
  sourceInfo?: Record<string, SourceInfo>;
}

export interface EditorState {
  /** The working edit (never persisted until Save). */
  edl: Edl;
  /** Name of the saved edit this working copy came from, or null for an unsaved edit. */
  name: string | null;
  /** Server id of the loaded saved edit, or null. */
  savedId: string | null;
  /** The virtual EDL catalog file this edit is bound to (feature 032 US4), or null. */
  virtualFileId: string | null;
  /** Unsaved changes since the last save/load. */
  dirty: boolean;
  /** Source ids referenced by the edit that could not be resolved on load (FR-015). */
  unresolvedSourceIds: string[];
  /** Display-only waveform peaks keyed by source id (never serialized — data-model §3). */
  peaksBySource: Record<string, Peaks>;
  /** Display-only source labels keyed by source id (never serialized). */
  sourceNames: Record<string, string>;
  /** Display-only source technical info keyed by source id (never serialized). */
  sourceInfo: Record<string, SourceInfo>;
  /** Display-only detected stereo phase-inversion per source id (Sprint 16 — FR-018; never serialized). */
  sourcePhase: Record<string, boolean>;
  /** Undo/redo history over the working edit (Sprint 16 — FR-010/011/012). */
  history: History<Edl>;
  /** Segment ids whose offline time-stretch is still computing (Sprint 21 US5; runtime-only). */
  stretchPendingIds: string[];
  /** A parked single-segment gesture whose INTENT overlapped (Sprint 22 US5, Q5): the timeline sits
   * at today's legal snap while the inline chooser offers Crossfade / Overwrite / Keep. */
  pendingOverlap: { trackIndex: number; segmentId: string; targetPositionFrames: number } | null;

  /** Start over with an empty edit (FR-004). */
  newEdit: () => void;
  /** Cache computed peaks for a source so its segments can render the waveform. */
  setSourcePeaks: (sourceId: string, peaks: Peaks) => void;
  /** Record detected stereo phase inversion for a source (FR-018). */
  setSourcePhase: (sourceId: string, inverted: boolean) => void;
  /** Append a whole-source segment at time 0 on a track (defaults to the active track), snapping forward (FR-002/FR-008). */
  addSource: (source: EditorSource, trackIndex?: number) => void;
  /** Append a new empty track and make it active (FR-001; undoable). */
  addTrack: () => void;
  /** Delete a track and its segments; refocus the nearest remaining lane (FR-003; undoable). */
  removeTrack: (trackIndex: number) => void;
  /** Set a track's default output (playback) level in dB (FR-015; undoable). */
  setTrackOutputLevel: (trackIndex: number, db: number) => void;
  /** Set a track's default input (record) level in dB (FR-016; undoable). */
  setTrackInputLevel: (trackIndex: number, db: number) => void;
  /** Reposition a segment; returns false if the move would overlap (rejected — legacy Sprint-16 path). */
  moveSegment: (trackIndex: number, segmentId: string, positionFrames: number) => boolean;
  /** Move a segment within/across tracks, snapping to the nearest legal position (FR-007/FR-008; undoable). */
  moveSegmentToTrack: (
    fromTrackIndex: number,
    segmentId: string,
    toTrackIndex: number,
    positionFrames: number,
  ) => void;
  /** Move a multi-segment selection as a rigid group by a time/track delta (FR-007; undoable). */
  moveSelection: (refs: readonly SegmentRef[], frameDelta: number, trackDelta?: number) => void;
  removeSegment: (trackIndex: number, segmentId: string) => void;
  /** Copy the current segment selection to the runtime clipboard (Sprint 18, FR-001; not undoable). */
  copySelection: () => void;
  /** Cut the current selection — copy to the clipboard and remove it as one undoable op (FR-002). */
  cutSelection: () => void;
  /** Delete the current selection without touching the clipboard (FR-026; undoable). */
  deleteSelection: () => void;
  /** Paste the clipboard at the playhead on the active track, selecting the new segments (FR-003). */
  paste: () => void;
  /** Split the segment under the playhead on the active track into two (Sprint 18, FR-006; undoable). */
  splitAtPlayhead: () => void;
  /** Trim leading/trailing silence from each selected (unlocked) segment as one op (FR-009; undoable). */
  trimSilenceSelection: (getSamples: (sourceFileId: string) => { channels: readonly Float32Array[] } | null) => void;
  /** Lock or unlock the current selection (batch, Sprint 18, FR-012; undoable). */
  setSelectionLocked: (locked: boolean) => void;
  /** Set a segment's display label (single-segment, Sprint 18, FR-015; undoable). */
  renameSegment: (trackIndex: number, segmentId: string, name: string) => void;
  /** Recolor the current selection from the palette (batch, Sprint 18, FR-016; undoable). */
  recolorSelection: (color: SegmentColor) => void;
  /** Apply/clear the reversible stereo phase fix on a segment (FR-019; undoable). */
  setSegmentPolarity: (trackIndex: number, segmentId: string, inverted: boolean) => void;
  /** Set the selection's level to an absolute dB value (Sprint 21 US1/US4; −60…+24; undoable). */
  setSelectionGain: (db: number) => void;
  /** Nudge the selection's level by a relative dB delta (Sprint 21 US1; clamped; undoable). */
  nudgeSelectionGain: (deltaDb: number) => void;
  /** Apply a gain to the transport selection RANGE on the active track — splits at the bounds and
   * gains only the covered span of each intersecting segment (Sprint 21 US1, FR-002; undoable). */
  applyGainToSelectionRange: (db: number) => void;
  /** Set a segment's fade-in/out lengths in frames (Sprint 21 US2; clamped; undoable). */
  setSegmentFade: (trackIndex: number, segmentId: string, fadeInFrames?: number, fadeOutFrames?: number) => void;
  /** Create a crossfade with the segment's predecessor (Sprint 22 US1; abutting pairs auto-pull the
   * incoming segment earlier by `frames`, clamped; one undoable step). Returns false when REFUSED
   * (no predecessor, locked, or no room — FR-002). */
  createCrossfade: (trackIndex: number, segmentId: string, frames: number, curve: FadeCurve) => boolean;
  /** Resize a crossfade by moving the incoming segment (clamped; 0 removes; undoable). Returns
   * false when refused (locked / follower collision / no crossfade). */
  setCrossfadeDuration: (trackIndex: number, segmentId: string, frames: number) => boolean;
  /** Swap the curve of an existing crossfade (Sprint 22 US1; undoable). */
  setCrossfadeCurve: (trackIndex: number, segmentId: string, curve: FadeCurve) => void;
  /** Remove a crossfade, re-abutting the pair (undoable). Returns false when refused (collision). */
  removeCrossfade: (trackIndex: number, segmentId: string) => boolean;
  /** Set the curve shape of a segment's plain fade-in or fade-out (Sprint 22 US1, FR-003; undoable). */
  setSegmentFadeCurve: (trackIndex: number, segmentId: string, which: 'in' | 'out', curve: FadeCurve) => void;
  /** Commit a completed merge (Sprint 22 US2): replace the members with the asset-backed segment as
   * ONE undoable step, register the asset source, and select the merged segment. Called by the
   * `mergeEdit` glue AFTER the render + upload succeeded — a failed merge never reaches here (FR-016). */
  applyMergeCommit: (
    refs: readonly SegmentRef[],
    asset: { id: string; frames: number; name?: string; durationMs?: number; sampleRateHz?: number; channels?: number },
    extent: MergeExtent,
  ) => void;
  /** A single-segment gesture ENDED with `desired` as its intent (Sprint 22 US5): when the intent
   * overlaps other segments the gesture PARKS as `pendingOverlap` (the segment stays at its legal
   * snap) so the inline chooser can convert it; otherwise any pending state clears. */
  commitPlacement: (trackIndex: number, segmentId: string, desiredPositionFrames: number) => void;
  /** Resolve the parked overlap: convert to a crossfade (default curve) / overwrite the covered
   * region / keep the legal snap — each conversion ONE undoable step (FR-004). */
  resolveOverlap: (choice: 'crossfade' | 'overwrite' | 'cancel') => void;
  /** Track fade: fade-in on the earliest segment, fade-out on the latest (Sprint 21 US2; undoable). */
  setTrackFade: (trackIndex: number, fadeInFrames?: number, fadeOutFrames?: number) => void;
  /** Normalize each selected (unlocked) segment's peak to the 0 dBFS ceiling by writing its gain —
   * ONE undoable commit; silent segments are left unchanged (Sprint 21 US3, FR-007/FR-008). */
  normalizeSelection: (getSamples: (sourceFileId: string) => { channels: readonly Float32Array[] } | null) => void;
  /** Set the selection's stereo pan (−1…+1, equal-power on playback; Sprint 21 US4; undoable). */
  setSelectionPan: (pan: number) => void;
  /** Time-stretch a segment to a ratio (0.5…2, pitch preserved; Sprint 21 US5). Returns false when
   * REFUSED (locked, or the new length would overlap the next segment — no ripple). When samples are
   * provided, the stretched buffer pre-computes OFF this task with a pending indicator (FR-013). */
  setSegmentStretch: (
    trackIndex: number,
    segmentId: string,
    ratio: number,
    getSamples?: (sourceFileId: string) => { channels: readonly Float32Array[] } | null,
  ) => boolean;
  /** Keep a recorded take: register its source and place a segment (+markers) at the record
   * position on the armed track, snapping under the no-overlap rule (Sprint 19, FR-004; undoable).
   * Returns the placed segment's id. */
  keepRecording: (take: RecordedTake) => string;
  /** Keep a punch take: re-splice the recorded span on the armed track with a segment referencing
   * the saved take source — ONE undoable commit (spec 030, FR-003/FR-005). Throws
   * `LockedRegionError`/`InvalidEdlError` (locked overlap re-check at keep; track gone) WITHOUT
   * touching the edit — the caller reports and the take stays retryable (FR-015). Returns the
   * placed segment's id. */
  keepPunch: (keep: PunchKeep) => string;
  /** Add a segment-relative marker to a segment (Sprint 19, FR-015/016; undoable). */
  addMarker: (trackIndex: number, segmentId: string, frameInSource: number, name?: string) => void;
  /** Remove a segment-relative marker from a segment (Sprint 19; undoable). */
  removeMarker: (trackIndex: number, segmentId: string, frameInSource: number) => void;
  /** Drop a marker at the playhead on the segment under it (active track) (Sprint 19, FR-015; undoable). */
  dropMarkerAtPlayhead: () => void;
  /** Undo the last edit-mutating operation, restoring exact prior state (FR-010). */
  undo: () => void;
  /** Redo the last undone operation (FR-010). */
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  setName: (name: string) => void;
  /** Record that the working edit was just saved server-side (clears dirty). */
  markSaved: (id: string, name: string) => void;
  /** Bind the working edit to a virtual EDL catalog file it was saved to / opened from (032 US4). */
  markVirtualSaved: (fileId: string, name: string) => void;
  /** Replace the working edit with a loaded saved edit (FR-013). */
  loadDocument: (document: EdlDocument, options: LoadOptions) => void;
}
