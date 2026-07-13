import {
  adjustSegmentGain as adjustSegmentGainInModel,
  applyGainToRange as applyGainToRangeInModel,
  findSegment,
  normalizeGain,
  segmentLength,
  setFadeCurve as setFadeCurveInModel,
  setSegmentFade as setSegmentFadeInModel,
  setSegmentGain as setSegmentGainInModel,
  setSegmentPan as setSegmentPanInModel,
  setSegmentStretch as setSegmentStretchInModel,
  setTrackFade as setTrackFadeInModel,
} from '../engine/edl';
import { peakDbOf } from '../engine/audioAnalysis';
import { ensureStretched } from '../engine/timeStretch';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import { type ActionCtx, newId } from './helpers';
import type { EditorState } from './types';

type ProcessingActions = Pick<
  EditorState,
  | 'setSelectionGain'
  | 'nudgeSelectionGain'
  | 'applyGainToSelectionRange'
  | 'setSegmentFade'
  | 'setSegmentFadeCurve'
  | 'setTrackFade'
  | 'normalizeSelection'
  | 'setSelectionPan'
  | 'setSegmentStretch'
>;

export function createProcessingActions({ set, get, commit, blockedDuringCapture, refTracks }: ActionCtx): ProcessingActions {
  return {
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

    setSegmentFadeCurve: (trackIndex, segmentId, which, curve) => {
      if (blockedDuringCapture([trackIndex])) return;
      const edl = setFadeCurveInModel(get().edl, [{ trackIndex, segmentId }], which, curve);
      if (edl !== get().edl) commit(edl);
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
  };
}
