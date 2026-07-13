import {
  applyMerge as applyMergeInModel,
  createCrossfade as createCrossfadeInModel,
  DEFAULT_CROSSFADE_CURVE,
  moveWithCrossfade as moveWithCrossfadeInModel,
  moveWithOverwrite as moveWithOverwriteInModel,
  removeCrossfade as removeCrossfadeInModel,
  segmentLength,
  setCrossfadeCurve as setCrossfadeCurveInModel,
  setCrossfadeDuration as setCrossfadeDurationInModel,
} from '../engine/edl';
import { registerAssetSource } from '../engine/assetSources';
import { useSelectionStore } from '../selectionStore';
import { type ActionCtx, newId } from './helpers';
import type { EditorState, SourceInfo } from './types';

type CrossfadeMergeActions = Pick<
  EditorState,
  | 'createCrossfade'
  | 'setCrossfadeDuration'
  | 'setCrossfadeCurve'
  | 'removeCrossfade'
  | 'applyMergeCommit'
  | 'commitPlacement'
  | 'resolveOverlap'
>;

export function createCrossfadeMergeActions({ set, get, commit, blockedDuringCapture, refTracks }: ActionCtx): CrossfadeMergeActions {
  return {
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
  };
}
