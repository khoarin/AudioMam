import {
  applyTrimSilence as applyTrimSilenceInModel,
  findSegment,
  moveSegment as moveSegmentInModel,
  moveSegmentToTrack as moveSegmentToTrackInModel,
  moveSelection as moveSelectionInModel,
  pasteSegments as pasteSegmentsInModel,
  removeSegment as removeSegmentInModel,
  removeSegments as removeSegmentsInModel,
  SegmentOverlapError,
  segmentLength,
  type SegmentRef,
  setSegmentColor as setSegmentColorInModel,
  setSegmentLocked as setSegmentLockedInModel,
  setSegmentName as setSegmentNameInModel,
  setSegmentPolarity as setSegmentPolarityInModel,
  splitSegment as splitSegmentInModel,
} from '../engine/edl';
import { scanSilenceBounds } from '../engine/silence';
import { useClipboardStore } from '../clipboardStore';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import { type ActionCtx, newId, pasteAnchorFrames } from './helpers';
import type { EditorState } from './types';

type SegmentActions = Pick<
  EditorState,
  | 'moveSegment'
  | 'moveSegmentToTrack'
  | 'moveSelection'
  | 'removeSegment'
  | 'copySelection'
  | 'cutSelection'
  | 'deleteSelection'
  | 'paste'
  | 'splitAtPlayhead'
  | 'trimSilenceSelection'
  | 'setSelectionLocked'
  | 'renameSegment'
  | 'recolorSelection'
  | 'setSegmentPolarity'
>;

export function createSegmentActions({ get, commit, blockedDuringCapture, refTracks }: ActionCtx): SegmentActions {
  return {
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
  };
}
