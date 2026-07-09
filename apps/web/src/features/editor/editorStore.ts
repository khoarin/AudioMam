import { create } from 'zustand';
import {
  type Edl,
  SegmentOverlapError,
  addSegmentAtStart,
  moveSegment as moveSegmentInModel,
  newEdit,
  removeSegment as removeSegmentInModel,
  sourceFramesFromDuration,
} from './engine/edlModel';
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

  /** Start over with an empty edit (FR-004). */
  newEdit: () => void;
  /** Cache computed peaks for a source so its segments can render the waveform. */
  setSourcePeaks: (sourceId: string, peaks: Peaks) => void;
  /** Append a whole-source segment at time 0, snapping forward (FR-008). */
  addSource: (source: EditorSource) => void;
  /** Reposition a segment; returns false if the move would overlap (rejected — FR-009). */
  moveSegment: (trackIndex: number, segmentId: string, positionFrames: number) => boolean;
  removeSegment: (trackIndex: number, segmentId: string) => void;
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

export const useEditorStore = create<EditorState>((set, get) => ({
  edl: newEdit(),
  name: null,
  savedId: null,
  dirty: false,
  unresolvedSourceIds: [],
  peaksBySource: {},
  sourceNames: {},
  sourceInfo: {},

  newEdit: () =>
    set({
      edl: newEdit(),
      name: null,
      savedId: null,
      dirty: false,
      unresolvedSourceIds: [],
      peaksBySource: {},
      sourceNames: {},
      sourceInfo: {},
    }),

  setSourcePeaks: (sourceId, peaks) =>
    set((state) => ({ peaksBySource: { ...state.peaksBySource, [sourceId]: peaks } })),

  addSource: (source) => {
    const out = sourceFramesFromDuration(source.durationMs, source.sampleRateHz);
    const edl = addSegmentAtStart(get().edl, {
      id: newId(),
      sourceFileId: source.id,
      sourceInFrames: 0,
      sourceOutFrames: out,
    });
    const info: SourceInfo = {
      name: source.name ?? source.id,
      format: source.format,
      sampleRateHz: source.sampleRateHz,
      channels: source.channels,
      durationMs: source.durationMs,
    };
    set((state) => ({
      edl,
      dirty: true,
      sourceNames: source.name
        ? { ...state.sourceNames, [source.id]: source.name }
        : state.sourceNames,
      sourceInfo: { ...state.sourceInfo, [source.id]: info },
    }));
  },

  moveSegment: (trackIndex, segmentId, positionFrames) => {
    try {
      const edl = moveSegmentInModel(get().edl, trackIndex, segmentId, positionFrames);
      set({ edl, dirty: true });
      return true;
    } catch (error) {
      if (error instanceof SegmentOverlapError) return false;
      throw error;
    }
  },

  removeSegment: (trackIndex, segmentId) =>
    set({ edl: removeSegmentInModel(get().edl, trackIndex, segmentId), dirty: true }),

  setName: (name) => set({ name, dirty: true }),

  markSaved: (id, name) => set({ savedId: id, name, dirty: false }),

  loadDocument: (document, options) =>
    set({
      edl: document as unknown as Edl,
      name: options.name,
      savedId: options.id,
      dirty: false,
      unresolvedSourceIds: options.unresolvedSourceIds,
      peaksBySource: {},
      sourceNames: options.sourceNames ?? {},
      sourceInfo: options.sourceInfo ?? {},
    }),
}));
