import { type FileEntry, type MediaFormat, saveRenderedEdit } from '@lib/apiClient';
import type { Edl } from './engine/edlModel';
import { renderEditToWav, renderRange, renderSegment } from './engine/renderEdit';
import { sourceMediaUrl } from './engine/assetSources';
import { useEditorStore } from './editorStore';
import { useSelectionStore } from './selectionStore';
import { useTransportStore } from './transportStore';

/**
 * Save-into-catalog orchestration glue (Sprint 22 US3, FR-008/FR-009/FR-010): render the chosen
 * SCOPE client-side — the whole edit, the frame-exact ALL-TRACKS mixdown of the transport
 * time-range (clarification Q9), or exactly one selected segment solo — then upload the PCM WAV
 * master to `POST /folders/{id}/files/from-edit`, where it becomes a NEW managed catalog file
 * (PCM stored as-is; BWF via the canonical transcode — clarification Q6). Saving is READ-ONLY:
 * the edit, its history, and every source stay untouched; the created file is removed via the
 * catalog trash, never editor undo (FR-013). Deps are injectable for tests (029 pattern).
 */

export type SaveScope = 'edit' | 'selection' | 'segment';

export interface SaveToCatalogRequest {
  scope: SaveScope;
  folderId: string;
  name: string;
  format: 'pcm_wav' | 'bwf';
}

/** What the deps.render receives — the scope resolved to a concrete render plan. */
export type RenderPlan =
  | { kind: 'edit' }
  | { kind: 'range'; startFrames: number; endFrames: number }
  | { kind: 'segment'; trackIndex: number; segmentId: string };

export interface SaveToCatalogDeps {
  render: (edl: Edl, plan: RenderPlan) => Promise<Uint8Array>;
  upload: (
    folderId: string,
    master: Uint8Array,
    name: string,
    format: 'pcm_wav' | 'bwf',
    signal?: AbortSignal,
  ) => Promise<FileEntry>;
}

export type SaveOutcome =
  | { kind: 'saved'; file: FileEntry }
  | { kind: 'refused' }
  | { kind: 'cancelled' }
  | { kind: 'failed'; reason: 'forbidden' | 'too-large' | 'failed' };

/** The playback resolver over the store's source info (assets route via the registry). */
function storeResolver() {
  const { sourceInfo } = useEditorStore.getState();
  return (id: string): { url: string; format: MediaFormat } | null => {
    const format = (sourceInfo[id]?.format ?? 'pcm_wav') as MediaFormat;
    return { url: sourceMediaUrl(id), format };
  };
}

function defaultRender(edl: Edl, plan: RenderPlan): Promise<Uint8Array> {
  const resolve = storeResolver();
  if (plan.kind === 'range') {
    return renderRange(edl, resolve, { startFrames: plan.startFrames, endFrames: plan.endFrames });
  }
  if (plan.kind === 'segment') return renderSegment(edl, resolve, plan.trackIndex, plan.segmentId);
  return renderEditToWav(edl, resolve);
}

function defaultUpload(
  folderId: string,
  master: Uint8Array,
  name: string,
  format: 'pcm_wav' | 'bwf',
  signal?: AbortSignal,
): Promise<FileEntry> {
  return saveRenderedEdit(folderId, new Blob([master as BlobPart], { type: 'audio/wav' }), name, format, signal);
}

/** Resolve the scope to a render plan, or null when the scope's prerequisites are missing. */
function planFor(scope: SaveScope): RenderPlan | null {
  if (scope === 'edit') return { kind: 'edit' };
  if (scope === 'selection') {
    const range = useTransportStore.getState().selection;
    if (!range || range.inFrames === range.outFrames) return null;
    return {
      kind: 'range',
      startFrames: Math.min(range.inFrames, range.outFrames),
      endFrames: Math.max(range.inFrames, range.outFrames),
    };
  }
  const selected = useSelectionStore.getState().selected;
  if (selected.length !== 1) return null;
  return { kind: 'segment', trackIndex: selected[0].trackIndex, segmentId: selected[0].segmentId };
}

const isAbort = (err: unknown): boolean =>
  err instanceof DOMException ? err.name === 'AbortError' : (err as { name?: string })?.name === 'AbortError';

export async function saveToCatalog(
  request: SaveToCatalogRequest,
  deps: Partial<SaveToCatalogDeps> = {},
  signal?: AbortSignal,
): Promise<SaveOutcome> {
  const plan = planFor(request.scope);
  if (!plan) return { kind: 'refused' }; // no range / not exactly one segment — no render round-trip

  const render = deps.render ?? defaultRender;
  const upload = deps.upload ?? defaultUpload;
  try {
    const master = await render(useEditorStore.getState().edl, plan);
    const file = await upload(request.folderId, master, request.name, request.format, signal);
    return { kind: 'saved', file };
  } catch (err) {
    if (isAbort(err)) return { kind: 'cancelled' };
    // ApiError carries the RFC 7807 status inside `problem`; test doubles may set it top-level.
    const shape = err as { problem?: { status?: number }; status?: number };
    const status = shape.problem?.status ?? shape.status;
    if (status === 403) return { kind: 'failed', reason: 'forbidden' };
    if (status === 413) return { kind: 'failed', reason: 'too-large' };
    return { kind: 'failed', reason: 'failed' };
  }
}
