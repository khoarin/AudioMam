import { create } from 'zustand';
import {
  type Edl,
  DEFAULT_CROSSFADE_CURVE,
  type FadeCurve,
  SegmentOverlapError,
  type SegmentColor,
  type SegmentMarker,
  addMarker as addMarkerInModel,
  createCrossfade as createCrossfadeInModel,
  removeCrossfade as removeCrossfadeInModel,
  setCrossfadeCurve as setCrossfadeCurveInModel,
  setCrossfadeDuration as setCrossfadeDurationInModel,
  setFadeCurve as setFadeCurveInModel,
  parse as parseEdl,
  serialize as serializeEdl,
  addRecordedSegment as addRecordedSegmentInModel,
  addSegmentAtStart,
  addTrack as addTrackInModel,
  applyMerge as applyMergeInModel,
  type MergeExtent,
  adjustSegmentGain as adjustSegmentGainInModel,
  applyGainToRange as applyGainToRangeInModel,
  applyTrimSilence as applyTrimSilenceInModel,
  findSegment,
  normalizeGain,
  removeMarker as removeMarkerInModel,
  type SegmentRef,
  setSegmentColor as setSegmentColorInModel,
  setSegmentFade as setSegmentFadeInModel,
  setSegmentGain as setSegmentGainInModel,
  setSegmentLocked as setSegmentLockedInModel,
  setSegmentName as setSegmentNameInModel,
  setSegmentPan as setSegmentPanInModel,
  setSegmentStretch as setSegmentStretchInModel,
  setTrackFade as setTrackFadeInModel,
  moveSegment as moveSegmentInModel,
  moveSegmentToTrack as moveSegmentToTrackInModel,
  moveWithCrossfade as moveWithCrossfadeInModel,
  moveWithOverwrite as moveWithOverwriteInModel,
  moveSelection as moveSelectionInModel,
  newEdit,
  pasteSegments as pasteSegmentsInModel,
  removeSegment as removeSegmentInModel,
  removeSegments as removeSegmentsInModel,
  removeTrack as removeTrackInModel,
  replaceRegionWithRecording as replaceRegionWithRecordingInModel,
  segmentLength,
  setSegmentPolarity as setSegmentPolarityInModel,
  setTrackInputLevel as setTrackInputLevelInModel,
  setTrackOutputLevel as setTrackOutputLevelInModel,
  sourceFramesFromDuration,
  splitSegment as splitSegmentInModel,
  trackEndFrames,
} from './engine/edlModel';
import { useSelectionStore } from './selectionStore';
import { useClipboardStore } from './clipboardStore';
import {
  clearAssetSources,
  registerAssetSource,
  registerAssetSourcesFrom,
} from './engine/assetSources';
import { peakDbOf } from './engine/audioAnalysis';
import { captureBlocksTracks } from './engine/captureGuard';
import { clearSampleCache } from './engine/sampleCache';
import { scanSilenceBounds } from './engine/silence';
import { clearStretchCache, ensureStretched } from './engine/timeStretch';
import {
  type History,
  canRedo as historyCanRedo,
  canUndo as historyCanUndo,
  initHistory,
  pushHistory,
  redo as redoHistory,
  resetHistory,
  undo as undoHistory,
} from './engine/history';
import { useTransportStore } from './transportStore';
import type { EdlDocument } from './editorSchemas';
import type { Peaks } from './engine/waveform';
import type { MediaFormat } from '@lib/apiClient';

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

interface LoadOptions {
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

interface EditorState {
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

let segmentCounter = 0;
const newId = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  segmentCounter += 1;
  return `seg-${segmentCounter}`;
};

/**
 * The paste anchor (Sprint 18, amended by spec 030 FR-013): while STOPPED it is the playhead, as
 * Sprint 18 shipped. While PLAYING the playhead is a moving target, so the anchor must be STABLE —
 * the current selection's start when one exists, else the play-start point. Never the live playhead.
 */
function pasteAnchorFrames(t: {
  status: string;
  playheadFrames: number;
  playStartFrames: number;
  selection: { inFrames: number; outFrames: number } | null;
}): number {
  if (t.status !== 'playing') return t.playheadFrames;
  if (t.selection) return Math.min(t.selection.inFrames, t.selection.outFrames);
  return t.playStartFrames;
}

const initialEdl = newEdit();

export const useEditorStore = create<EditorState>((set, get) => {
  /** Commit a new working edit: record it on the undo stack and mark dirty (FR-010/011). */
  const commit = (edl: Edl, extra: Partial<EditorState> = {}): void =>
    set((state) => ({ edl, history: pushHistory(state.history, edl), dirty: true, ...extra }));

  /**
   * Capture guard (spec 030 US3, FR-011/FR-012): while a punch take captures, mutations touching
   * the ARMED track are refused with a localized notice (surfaced by the punch status line);
   * everything else stays live. Returns true when the calling mutation must bail.
   */
  const blockedDuringCapture = (trackIndexes: readonly number[]): boolean => {
    const transport = useTransportStore.getState();
    if (!captureBlocksTracks(transport.punchStatus, transport.armedTrackIndex, trackIndexes)) return false;
    transport.setCaptureNotice('editor.punch.armedBusy');
    return true;
  };

  const refTracks = (refs: readonly SegmentRef[]): number[] => refs.map((r) => r.trackIndex);

  return {
    edl: initialEdl,
    name: null,
    savedId: null,
    virtualFileId: null,
    dirty: false,
    unresolvedSourceIds: [],
    peaksBySource: {},
    sourceNames: {},
    sourceInfo: {},
    sourcePhase: {},
    history: initHistory(initialEdl),
    stretchPendingIds: [],
    pendingOverlap: null,

    newEdit: () => {
      const edl = newEdit();
      useTransportStore.getState().reset();
      useSelectionStore.getState().reset();
      useClipboardStore.getState().reset();
      clearStretchCache(); // runtime compute cache — a fresh edit starts clean (Sprint 21)
      clearSampleCache();
      clearAssetSources(); // Sprint 22 US2 — a fresh edit references no merge bounces
      set({
        edl,
        name: null,
        savedId: null,
        virtualFileId: null,
        dirty: false,
        unresolvedSourceIds: [],
        peaksBySource: {},
        sourceNames: {},
        sourceInfo: {},
        sourcePhase: {},
        history: resetHistory(edl),
        stretchPendingIds: [],
        pendingOverlap: null,
      });
    },

    setSourcePeaks: (sourceId, peaks) =>
      set((state) => ({ peaksBySource: { ...state.peaksBySource, [sourceId]: peaks } })),

    setSourcePhase: (sourceId, inverted) =>
      set((state) => ({ sourcePhase: { ...state.sourcePhase, [sourceId]: inverted } })),

    addSource: (source, trackIndex) => {
      const out = sourceFramesFromDuration(source.durationMs, source.sampleRateHz);
      const current = get().edl;
      const active = useTransportStore.getState().activeTrackIndex;
      const target = Math.min(current.tracks.length - 1, Math.max(0, trackIndex ?? active));
      if (blockedDuringCapture([target])) return; // drops onto the armed lane wait (FR-011)
      const edl = addSegmentAtStart(
        current,
        { id: newId(), sourceFileId: source.id, sourceInFrames: 0, sourceOutFrames: out },
        target,
      );
      const info: SourceInfo = {
        name: source.name ?? source.id,
        format: source.format,
        sampleRateHz: source.sampleRateHz,
        channels: source.channels,
        durationMs: source.durationMs,
      };
      const { sourceNames, sourceInfo } = get();
      commit(edl, {
        sourceNames: source.name ? { ...sourceNames, [source.id]: source.name } : sourceNames,
        sourceInfo: { ...sourceInfo, [source.id]: info },
      });
    },

    addTrack: () => {
      const edl = addTrackInModel(get().edl);
      commit(edl);
      useTransportStore.getState().setActiveTrack(edl.tracks.length - 1); // the new lane becomes active
    },

    removeTrack: (trackIndex) => {
      if (blockedDuringCapture([trackIndex])) return; // the armed lane is capturing (FR-012)
      const edl = removeTrackInModel(get().edl, trackIndex);
      commit(edl);
      useSelectionStore.getState().prune(edl);
      // Refocus the nearest remaining lane (clamped to the new track count).
      useTransportStore.getState().setActiveTrack(Math.min(trackIndex, edl.tracks.length - 1));
    },

    setTrackOutputLevel: (trackIndex, db) =>
      commit(setTrackOutputLevelInModel(get().edl, trackIndex, db)),

    setTrackInputLevel: (trackIndex, db) =>
      commit(setTrackInputLevelInModel(get().edl, trackIndex, db)),

    moveSegment: (trackIndex, segmentId, positionFrames) => {
      if (blockedDuringCapture([trackIndex])) return false;
      try {
        commit(moveSegmentInModel(get().edl, trackIndex, segmentId, positionFrames));
        return true;
      } catch (error) {
        if (error instanceof SegmentOverlapError) return false;
        throw error;
      }
    },

    moveSegmentToTrack: (fromTrackIndex, segmentId, toTrackIndex, positionFrames) => {
      if (blockedDuringCapture([fromTrackIndex, toTrackIndex])) return;
      commit(moveSegmentToTrackInModel(get().edl, fromTrackIndex, segmentId, toTrackIndex, positionFrames));
      useSelectionStore.getState().prune(get().edl);
    },

    moveSelection: (refs, frameDelta, trackDelta = 0) => {
      if (refs.length === 0) return;
      // Source lanes AND (shifted) target lanes must be clear of the capturing track (FR-012).
      const touched = trackDelta === 0 ? refTracks(refs) : [...refTracks(refs), ...refs.map((r) => r.trackIndex + trackDelta)];
      if (blockedDuringCapture(touched)) return;
      commit(moveSelectionInModel(get().edl, refs, frameDelta, trackDelta));
    },

    removeSegment: (trackIndex, segmentId) => {
      if (blockedDuringCapture([trackIndex])) return;
      commit(removeSegmentInModel(get().edl, trackIndex, segmentId));
      useSelectionStore.getState().prune(get().edl);
    },

    copySelection: () => {
      useClipboardStore.getState().copy(get().edl, useSelectionStore.getState().selected);
    },

    cutSelection: () => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      useClipboardStore.getState().copy(get().edl, refs);
      commit(removeSegmentsInModel(get().edl, refs));
      useSelectionStore.getState().prune(get().edl);
    },

    deleteSelection: () => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      commit(removeSegmentsInModel(get().edl, refs));
      useSelectionStore.getState().prune(get().edl);
    },

    paste: () => {
      const payload = useClipboardStore.getState().payload;
      if (!payload || payload.items.length === 0) return;
      const maxIndex = get().edl.tracks.length - 1;
      const pasteTargets = payload.items.map((it) => Math.min(maxIndex, Math.max(0, it.trackIndex)));
      if (blockedDuringCapture(pasteTargets)) return; // paste-onto the armed lane waits (FR-012)
      const before = new Set(get().edl.tracks.flatMap((t) => t.segments.map((s) => s.id)));
      const anchor = pasteAnchorFrames(useTransportStore.getState());
      const edl = pasteSegmentsInModel(get().edl, payload, anchor, newId);
      commit(edl);
      const pasted: SegmentRef[] = edl.tracks.flatMap((t) =>
        t.segments.filter((s) => !before.has(s.id)).map((s) => ({ trackIndex: t.index, segmentId: s.id })),
      );
      useSelectionStore.setState({ selected: pasted });
      // Sprint 22 US5: a SINGLE-item paste whose intent (the anchor) was snapped away parks the
      // overlap for the inline chooser; group pastes keep today's whole-group snap (Q5, plan U1).
      if (pasted.length === 1 && payload.items.length === 1) {
        const intended = anchor + Math.max(0, Math.round(payload.items[0].relativePositionFrames));
        const placed = findSegment(edl, pasted[0]);
        if (placed && placed.positionFrames !== intended) {
          get().commitPlacement(pasted[0].trackIndex, pasted[0].segmentId, intended);
        }
      }
    },

    splitAtPlayhead: () => {
      const active = useTransportStore.getState().activeTrackIndex;
      if (blockedDuringCapture([active])) return;
      const at = useTransportStore.getState().playheadFrames;
      const track = get().edl.tracks.find((t) => t.index === active);
      const seg = track?.segments.find(
        (s) => at > s.positionFrames && at < s.positionFrames + segmentLength(s),
      );
      if (!seg) return; // playhead not strictly inside a segment on the active lane → no-op
      commit(splitSegmentInModel(get().edl, active, seg.id, at, newId));
    },

    trimSilenceSelection: (getSamples) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      let edl = get().edl;
      let changed = false;
      for (const r of refs) {
        const seg = edl.tracks.find((t) => t.index === r.trackIndex)?.segments.find((s) => s.id === r.segmentId);
        if (!seg || seg.locked === true) continue;
        const decoded = getSamples(seg.sourceFileId);
        if (!decoded) continue;
        const window = decoded.channels.map((ch) => ch.subarray(seg.sourceInFrames, seg.sourceOutFrames));
        const bounds = scanSilenceBounds(window);
        if (!bounds) continue; // fully silent → no-op
        const next = applyTrimSilenceInModel(edl, r.trackIndex, r.segmentId, bounds.firstAudibleFrame, bounds.lastAudibleFrame);
        if (next !== edl) {
          edl = next;
          changed = true;
        }
      }
      if (changed) commit(edl);
    },

    setSelectionLocked: (locked) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0) return;
      commit(setSegmentLockedInModel(get().edl, refs, locked));
    },

    renameSegment: (trackIndex, segmentId, name) =>
      commit(setSegmentNameInModel(get().edl, trackIndex, segmentId, name)),

    recolorSelection: (color) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0) return;
      commit(setSegmentColorInModel(get().edl, refs, color));
    },

    setSegmentPolarity: (trackIndex, segmentId, inverted) =>
      commit(setSegmentPolarityInModel(get().edl, trackIndex, segmentId, inverted)),

    setSelectionGain: (db) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      const edl = setSegmentGainInModel(get().edl, refs, db);
      if (edl !== get().edl) commit(edl); // all-locked/refused batches never push a no-op undo entry
    },

    nudgeSelectionGain: (deltaDb) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      const edl = adjustSegmentGainInModel(get().edl, refs, deltaDb);
      if (edl !== get().edl) commit(edl);
    },

    applyGainToSelectionRange: (db) => {
      const transport = useTransportStore.getState();
      const range = transport.selection;
      if (!range || range.inFrames === range.outFrames) return; // no/zero-length range → nothing to gain
      const active = transport.activeTrackIndex;
      if (blockedDuringCapture([active])) return;
      const start = Math.min(range.inFrames, range.outFrames);
      const end = Math.max(range.inFrames, range.outFrames);
      // Apply to every (unlocked) segment the range intersects on the active track — one commit.
      let edl = get().edl;
      const track = edl.tracks.find((t) => t.index === active);
      const targets = (track?.segments ?? [])
        .filter((s) => s.positionFrames < end && start < s.positionFrames + segmentLength(s))
        .map((s) => s.id);
      for (const segmentId of targets) {
        edl = applyGainToRangeInModel(edl, active, segmentId, start, end, db, newId);
      }
      if (edl !== get().edl) commit(edl);
    },

    setSegmentFade: (trackIndex, segmentId, fadeInFrames, fadeOutFrames) => {
      if (blockedDuringCapture([trackIndex])) return;
      const edl = setSegmentFadeInModel(get().edl, trackIndex, segmentId, fadeInFrames, fadeOutFrames);
      if (edl !== get().edl) commit(edl);
    },

    createCrossfade: (trackIndex, segmentId, frames, curve) => {
      if (blockedDuringCapture([trackIndex])) return false;
      const edl = createCrossfadeInModel(get().edl, trackIndex, segmentId, frames, curve);
      if (edl === get().edl) return false; // refused (no predecessor / locked / no room)
      commit(edl);
      return true;
    },

    setCrossfadeDuration: (trackIndex, segmentId, frames) => {
      if (blockedDuringCapture([trackIndex])) return false;
      const edl = setCrossfadeDurationInModel(get().edl, trackIndex, segmentId, frames);
      if (edl === get().edl) return false;
      commit(edl);
      return true;
    },

    setCrossfadeCurve: (trackIndex, segmentId, curve) => {
      if (blockedDuringCapture([trackIndex])) return;
      const edl = setCrossfadeCurveInModel(get().edl, trackIndex, segmentId, curve);
      if (edl !== get().edl) commit(edl);
    },

    removeCrossfade: (trackIndex, segmentId) => {
      if (blockedDuringCapture([trackIndex])) return false;
      const edl = removeCrossfadeInModel(get().edl, trackIndex, segmentId);
      if (edl === get().edl) return false;
      commit(edl);
      return true;
    },

    setSegmentFadeCurve: (trackIndex, segmentId, which, curve) => {
      if (blockedDuringCapture([trackIndex])) return;
      const edl = setFadeCurveInModel(get().edl, [{ trackIndex, segmentId }], which, curve);
      if (edl !== get().edl) commit(edl);
    },

    applyMergeCommit: (refs, asset, extent) => {
      if (blockedDuringCapture([...refTracks(refs), extent.targetTrackIndex])) return;
      const segmentId = newId();
      const edl = applyMergeInModel(get().edl, refs, { id: asset.id, frames: asset.frames }, extent, segmentId);
      if (edl === get().edl) return;
      registerAssetSource(asset.id); // resolvers route the merged source to /editor/assets/{id}/media
      const info: SourceInfo = {
        name: asset.name ?? 'Merged',
        format: 'pcm_wav',
        sampleRateHz: asset.sampleRateHz,
        channels: asset.channels,
        durationMs: asset.durationMs,
      };
      commit(edl, { sourceInfo: { ...get().sourceInfo, [asset.id]: info } });
      useSelectionStore.getState().prune(edl);
      // Select the merged segment so the user can immediately act on it (rename, save, audition).
      useSelectionStore.setState({ selected: [{ trackIndex: extent.targetTrackIndex, segmentId }] });
    },

    commitPlacement: (trackIndex, segmentId, desiredPositionFrames) => {
      const edl = get().edl;
      const track = edl.tracks.find((tr) => tr.index === trackIndex);
      const seg = track?.segments.find((s) => s.id === segmentId);
      if (!track || !seg || seg.locked === true) {
        set({ pendingOverlap: null });
        return;
      }
      const desired = Math.max(0, Math.round(desiredPositionFrames));
      const len = segmentLength(seg);
      const overlapsOther = track.segments.some(
        (s) =>
          s.id !== segmentId &&
          desired < s.positionFrames + segmentLength(s) &&
          s.positionFrames < desired + len,
      );
      set({
        pendingOverlap: overlapsOther
          ? { trackIndex, segmentId, targetPositionFrames: desired }
          : null,
      });
    },

    resolveOverlap: (choice) => {
      const pending = get().pendingOverlap;
      set({ pendingOverlap: null });
      if (!pending || choice === 'cancel') return; // Keep — the legal snap already stands
      if (blockedDuringCapture([pending.trackIndex])) return;
      const edl =
        choice === 'overwrite'
          ? moveWithOverwriteInModel(get().edl, pending.trackIndex, pending.segmentId, pending.targetPositionFrames, newId)
          : moveWithCrossfadeInModel(get().edl, pending.trackIndex, pending.segmentId, pending.targetPositionFrames, DEFAULT_CROSSFADE_CURVE);
      if (edl !== get().edl) {
        commit(edl);
        useSelectionStore.getState().prune(edl);
      }
    },

    setTrackFade: (trackIndex, fadeInFrames, fadeOutFrames) => {
      if (blockedDuringCapture([trackIndex])) return;
      const edl = setTrackFadeInModel(get().edl, trackIndex, fadeInFrames, fadeOutFrames);
      if (edl !== get().edl) commit(edl);
    },

    normalizeSelection: (getSamples) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      let edl = get().edl;
      for (const r of refs) {
        const seg = findSegment(edl, r);
        if (!seg || seg.locked === true) continue;
        const decoded = getSamples(seg.sourceFileId);
        if (!decoded) continue;
        const peakDb = peakDbOf(decoded.channels, seg.sourceInFrames, seg.sourceOutFrames);
        if (peakDb === Number.NEGATIVE_INFINITY) continue; // silent — normalize is a no-op (FR-008)
        edl = setSegmentGainInModel(edl, [r], normalizeGain(peakDb));
      }
      if (edl !== get().edl) commit(edl); // one undoable step for the whole selection
    },

    setSelectionPan: (pan) => {
      const refs = useSelectionStore.getState().selected;
      if (refs.length === 0 || blockedDuringCapture(refTracks(refs))) return;
      const edl = setSegmentPanInModel(get().edl, refs, pan);
      if (edl !== get().edl) commit(edl);
    },

    setSegmentStretch: (trackIndex, segmentId, ratio, getSamples) => {
      if (blockedDuringCapture([trackIndex])) return false;
      const edl = setSegmentStretchInModel(get().edl, trackIndex, segmentId, ratio);
      if (edl === get().edl) return false; // refused (locked / overlap) or unchanged
      commit(edl);
      // Pre-compute the stretched buffer OFF this task (research §1): pending indicator while it
      // runs; the transport is never blocked by the first playback of a freshly-stretched segment.
      const seg = findSegment(edl, { trackIndex, segmentId });
      if (seg && (seg.stretch ?? 1) !== 1 && getSamples) {
        set((state) => ({ stretchPendingIds: [...state.stretchPendingIds, segmentId] }));
        void ensureStretched(
          seg.sourceFileId,
          seg.sourceInFrames,
          seg.sourceOutFrames,
          seg.stretch ?? 1,
          () => getSamples(seg.sourceFileId)?.channels ?? null,
        ).finally(() =>
          set((state) => ({ stretchPendingIds: state.stretchPendingIds.filter((id) => id !== segmentId) })),
        );
      }
      return true;
    },

    keepRecording: (take) => {
      const out = sourceFramesFromDuration(take.source.durationMs, take.source.sampleRateHz);
      const current = get().edl;
      const target = Math.min(current.tracks.length - 1, Math.max(0, take.trackIndex));
      // Buffered elapsed-frame offsets → source-frame points (fresh whole-source take ⇒ sourceIn = 0).
      const markers: SegmentMarker[] = take.markerOffsets
        .map((o) => ({ frameInSource: Math.max(0, Math.round(o)) }))
        .filter((m) => m.frameInSource < out);
      const segmentId = newId();
      // Append the take after the target track's last existing segment (spec 028, playhead-independent).
      const placeAt = trackEndFrames(current, target);
      const edl = addRecordedSegmentInModel(
        current,
        { id: segmentId, sourceFileId: take.source.id, sourceInFrames: 0, sourceOutFrames: out, markers },
        target,
        placeAt,
      );
      const info: SourceInfo = {
        name: take.source.name ?? take.source.id,
        format: take.source.format,
        sampleRateHz: take.source.sampleRateHz,
        channels: take.source.channels,
        durationMs: take.source.durationMs,
      };
      const { sourceNames, sourceInfo } = get();
      commit(edl, {
        sourceNames: take.source.name ? { ...sourceNames, [take.source.id]: take.source.name } : sourceNames,
        sourceInfo: { ...sourceInfo, [take.source.id]: info },
      });
      // Select the newly-placed take so the user can immediately act on it.
      useSelectionStore.setState({ selected: [{ trackIndex: target, segmentId }] });
      return segmentId;
    },

    keepPunch: (keep) => {
      const segmentId = newId();
      // The placed segment spans the recorded audio, never more than the replaced region (data-model §2.2).
      const lengthFrames = Math.min(keep.takeLengthFrames, keep.span.endFrames - keep.span.inFrames);
      // Throws (locked overlap re-check at keep / track gone) BEFORE any state change — no half-splice.
      const edl = replaceRegionWithRecordingInModel(
        get().edl,
        keep.trackIndex,
        keep.span,
        { id: segmentId, sourceFileId: keep.source.id, lengthFrames },
        newId,
      );
      const info: SourceInfo = {
        name: keep.source.name ?? keep.source.id,
        format: keep.source.format,
        sampleRateHz: keep.source.sampleRateHz,
        channels: keep.source.channels,
        durationMs: keep.source.durationMs,
      };
      const { sourceNames, sourceInfo } = get();
      commit(edl, {
        sourceNames: keep.source.name ? { ...sourceNames, [keep.source.id]: keep.source.name } : sourceNames,
        sourceInfo: { ...sourceInfo, [keep.source.id]: info },
      });
      useSelectionStore.getState().prune(edl);
      // Select the spliced take so the user can immediately audition/act on it.
      useSelectionStore.setState({ selected: [{ trackIndex: keep.trackIndex, segmentId }] });
      return segmentId;
    },

    addMarker: (trackIndex, segmentId, frameInSource, name) => {
      const edl = addMarkerInModel(get().edl, trackIndex, segmentId, frameInSource, name);
      if (edl !== get().edl) commit(edl);
    },

    removeMarker: (trackIndex, segmentId, frameInSource) => {
      const edl = removeMarkerInModel(get().edl, trackIndex, segmentId, frameInSource);
      if (edl !== get().edl) commit(edl);
    },

    dropMarkerAtPlayhead: () => {
      const active = useTransportStore.getState().activeTrackIndex;
      const at = useTransportStore.getState().playheadFrames;
      const track = get().edl.tracks.find((t) => t.index === active);
      const seg = track?.segments.find((s) => at >= s.positionFrames && at < s.positionFrames + segmentLength(s));
      if (!seg || seg.locked === true) return; // playhead not inside an editable segment on the active lane
      const frameInSource = seg.sourceInFrames + (at - seg.positionFrames);
      const edl = addMarkerInModel(get().edl, active, seg.id, frameInSource);
      if (edl !== get().edl) commit(edl);
    },

    undo: () => {
      const history = undoHistory(get().history);
      set({ history, edl: history.present, dirty: true });
    },

    redo: () => {
      const history = redoHistory(get().history);
      set({ history, edl: history.present, dirty: true });
    },

    canUndo: () => historyCanUndo(get().history),
    canRedo: () => historyCanRedo(get().history),

    setName: (name) => set({ name, dirty: true }),

    markSaved: (id, name) => set({ savedId: id, name, dirty: false }),

    markVirtualSaved: (fileId, name) => set({ virtualFileId: fileId, name, dirty: false }),

    loadDocument: (document, options) => {
      // Engine parse upgrades an older stored envelope (v1–v6 → v7) and validates the invariants —
      // a pre-Sprint-22 edit reopens with hard cuts / linear fades and becomes v7 on the next save
      // (SC-008); a current document round-trips identically.
      const edl = parseEdl(serializeEdl(document as unknown as Edl));
      useTransportStore.getState().reset();
      useSelectionStore.getState().reset();
      useClipboardStore.getState().reset();
      clearStretchCache(); // runtime compute cache — a loaded edit re-stretches on demand (Sprint 21)
      clearSampleCache();
      clearAssetSources();
      registerAssetSourcesFrom(edl); // Sprint 22 US2 — asset-backed segments resolve via /editor/assets
      set({
        edl,
        name: options.name,
        savedId: options.id,
        virtualFileId: options.virtualFileId ?? null,
        dirty: false,
        unresolvedSourceIds: options.unresolvedSourceIds,
        peaksBySource: {},
        sourceNames: options.sourceNames ?? {},
        sourceInfo: options.sourceInfo ?? {},
        sourcePhase: {},
        history: resetHistory(edl),
        stretchPendingIds: [],
        pendingOverlap: null,
      });
    },
  };
});
