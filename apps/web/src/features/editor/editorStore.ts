import { create } from 'zustand';
import {
  type Edl,
  SegmentOverlapError,
  addSegmentAtStart,
  addTrack as addTrackInModel,
  type SegmentRef,
  moveSegment as moveSegmentInModel,
  moveSegmentToTrack as moveSegmentToTrackInModel,
  moveSelection as moveSelectionInModel,
  newEdit,
  removeSegment as removeSegmentInModel,
  removeTrack as removeTrackInModel,
  setSegmentPolarity as setSegmentPolarityInModel,
  setTrackInputLevel as setTrackInputLevelInModel,
  setTrackOutputLevel as setTrackOutputLevelInModel,
  sourceFramesFromDuration,
} from './engine/edlModel';
import { useSelectionStore } from './selectionStore';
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
  /** Apply/clear the reversible stereo phase fix on a segment (FR-019; undoable). */
  setSegmentPolarity: (trackIndex: number, segmentId: string, inverted: boolean) => void;
  /** Undo the last edit-mutating operation, restoring exact prior state (FR-010). */
  undo: () => void;
  /** Redo the last undone operation (FR-010). */
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  setName: (name: string) => void;
  /** Record that the working edit was just saved server-side (clears dirty). */
  markSaved: (id: string, name: string) => void;
  /** Replace the working edit with a loaded saved edit (FR-013). */
  loadDocument: (document: EdlDocument, options: LoadOptions) => void;
}

let segmentCounter = 0;
const newId = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  segmentCounter += 1;
  return `seg-${segmentCounter}`;
};

const initialEdl = newEdit();

export const useEditorStore = create<EditorState>((set, get) => {
  /** Commit a new working edit: record it on the undo stack and mark dirty (FR-010/011). */
  const commit = (edl: Edl, extra: Partial<EditorState> = {}): void =>
    set((state) => ({ edl, history: pushHistory(state.history, edl), dirty: true, ...extra }));

  return {
    edl: initialEdl,
    name: null,
    savedId: null,
    dirty: false,
    unresolvedSourceIds: [],
    peaksBySource: {},
    sourceNames: {},
    sourceInfo: {},
    sourcePhase: {},
    history: initHistory(initialEdl),

    newEdit: () => {
      const edl = newEdit();
      useTransportStore.getState().reset();
      useSelectionStore.getState().reset();
      set({
        edl,
        name: null,
        savedId: null,
        dirty: false,
        unresolvedSourceIds: [],
        peaksBySource: {},
        sourceNames: {},
        sourceInfo: {},
        sourcePhase: {},
        history: resetHistory(edl),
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
      try {
        commit(moveSegmentInModel(get().edl, trackIndex, segmentId, positionFrames));
        return true;
      } catch (error) {
        if (error instanceof SegmentOverlapError) return false;
        throw error;
      }
    },

    moveSegmentToTrack: (fromTrackIndex, segmentId, toTrackIndex, positionFrames) => {
      commit(moveSegmentToTrackInModel(get().edl, fromTrackIndex, segmentId, toTrackIndex, positionFrames));
      useSelectionStore.getState().prune(get().edl);
    },

    moveSelection: (refs, frameDelta, trackDelta = 0) => {
      if (refs.length === 0) return;
      commit(moveSelectionInModel(get().edl, refs, frameDelta, trackDelta));
    },

    removeSegment: (trackIndex, segmentId) => {
      commit(removeSegmentInModel(get().edl, trackIndex, segmentId));
      useSelectionStore.getState().prune(get().edl);
    },

    setSegmentPolarity: (trackIndex, segmentId, inverted) =>
      commit(setSegmentPolarityInModel(get().edl, trackIndex, segmentId, inverted)),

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

    loadDocument: (document, options) => {
      const edl = document as unknown as Edl;
      useTransportStore.getState().reset();
      useSelectionStore.getState().reset();
      set({
        edl,
        name: options.name,
        savedId: options.id,
        dirty: false,
        unresolvedSourceIds: options.unresolvedSourceIds,
        peaksBySource: {},
        sourceNames: options.sourceNames ?? {},
        sourceInfo: options.sourceInfo ?? {},
        sourcePhase: {},
        history: resetHistory(edl),
      });
    },
  };
});
