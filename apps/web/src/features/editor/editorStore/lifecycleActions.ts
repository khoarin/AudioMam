import { type Edl, newEdit as newEditInModel, parse as parseEdl, serialize as serializeEdl } from '../engine/edl';
import {
  canRedo as historyCanRedo,
  canUndo as historyCanUndo,
  redo as redoHistory,
  resetHistory,
  undo as undoHistory,
} from '../engine/history';
import { clearAssetSources, registerAssetSourcesFrom } from '../engine/assetSources';
import { clearSampleCache } from '../engine/sampleCache';
import { clearStretchCache } from '../engine/timeStretch';
import { useClipboardStore } from '../clipboardStore';
import { useSelectionStore } from '../selectionStore';
import { useTransportStore } from '../transportStore';
import type { ActionCtx } from './helpers';
import type { EditorState } from './types';

type LifecycleActions = Pick<
  EditorState,
  | 'newEdit'
  | 'undo'
  | 'redo'
  | 'canUndo'
  | 'canRedo'
  | 'setName'
  | 'markSaved'
  | 'markVirtualSaved'
  | 'loadDocument'
>;

export function createLifecycleActions({ set, get }: ActionCtx): LifecycleActions {
  return {
    newEdit: () => {
      const edl = newEditInModel();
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
}
