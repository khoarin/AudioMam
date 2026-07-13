import { create } from 'zustand';
import { newEdit } from '../engine/edl';
import { initHistory } from '../engine/history';
import { makeContext } from './helpers';
import { createCrossfadeMergeActions } from './crossfadeMergeActions';
import { createLifecycleActions } from './lifecycleActions';
import { createProcessingActions } from './processingActions';
import { createRecordingActions } from './recordingActions';
import { createSegmentActions } from './segmentActions';
import { createSourceTrackActions } from './sourceTrackActions';
import type { EditorState } from './types';

export type { EditorSource, PunchKeep, RecordedTake, SourceInfo, LoadOptions, EditorState } from './types';

const initialEdl = newEdit();

/**
 * The editor's working-edit store. Split into cohesive action groups (source/track, segment,
 * processing, crossfade/merge/overlap, recording, lifecycle) that each close over the shared
 * `set`/`get` + `commit`/`blockedDuringCapture` context (see ./helpers) — identical update semantics
 * to the pre-split single-closure store, just organized by concern.
 */
export const useEditorStore = create<EditorState>((set, get) => {
  const ctx = makeContext(set, get);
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
    ...createLifecycleActions(ctx),
    ...createSourceTrackActions(ctx),
    ...createSegmentActions(ctx),
    ...createProcessingActions(ctx),
    ...createCrossfadeMergeActions(ctx),
    ...createRecordingActions(ctx),
  };
});
