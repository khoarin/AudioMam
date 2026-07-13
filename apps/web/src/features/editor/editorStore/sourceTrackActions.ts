import {
  addSegmentAtStart,
  addTrack as addTrackInModel,
  removeTrack as removeTrackInModel,
  setTrackInputLevel as setTrackInputLevelInModel,
  setTrackOutputLevel as setTrackOutputLevelInModel,
  sourceFramesFromDuration,
} from '../engine/edl';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import { type ActionCtx, newId } from './helpers';
import type { EditorState, SourceInfo } from './types';

type SourceTrackActions = Pick<
  EditorState,
  | 'setSourcePeaks'
  | 'setSourcePhase'
  | 'addSource'
  | 'addTrack'
  | 'removeTrack'
  | 'setTrackOutputLevel'
  | 'setTrackInputLevel'
>;

export function createSourceTrackActions({ set, get, commit, blockedDuringCapture }: ActionCtx): SourceTrackActions {
  return {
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

    setTrackOutputLevel: (trackIndex, db) => commit(setTrackOutputLevelInModel(get().edl, trackIndex, db)),

    setTrackInputLevel: (trackIndex, db) => commit(setTrackInputLevelInModel(get().edl, trackIndex, db)),
  };
}
