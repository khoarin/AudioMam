import {
  addMarker as addMarkerInModel,
  addRecordedSegment as addRecordedSegmentInModel,
  removeMarker as removeMarkerInModel,
  replaceRegionWithRecording as replaceRegionWithRecordingInModel,
  type SegmentMarker,
  segmentLength,
  sourceFramesFromDuration,
  trackEndFrames,
} from '../engine/edl';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import { type ActionCtx, newId } from './helpers';
import type { EditorState, SourceInfo } from './types';

type RecordingActions = Pick<
  EditorState,
  'keepRecording' | 'keepPunch' | 'addMarker' | 'removeMarker' | 'dropMarkerAtPlayhead'
>;

export function createRecordingActions({ get, commit }: ActionCtx): RecordingActions {
  return {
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
  };
}
