import { saveVirtualEdl as saveVirtualEdlApi, updateVirtualEdl as updateVirtualEdlApi, type FileEntry } from '@lib/apiClient';
import { type Edl, serialize } from './engine/edlModel';
import { useEditorStore } from './editorStore';

/**
 * Virtual-EDL save glue (Sprint 22 US4, FR-011/FR-012): persist the WORKING edit as a first-class
 * catalog file whose content is the envelope (no rendered media — saving never renders and never
 * mutates a source). `Save` with a bound `virtualFileId` re-saves the SAME file in place (Q8);
 * `Save as new` creates another. The referenced-source list is derived CLIENT-SIDE — the distinct
 * catalog `sourceFileId`s of non-asset segments (Q11: the server never parses the envelope; edit
 * assets are an owner-scoped editor concern, not catalog files).
 */

export type VirtualEdlOutcome =
  | { kind: 'saved'; file: { id: string; name: string } }
  | { kind: 'refused' }
  | { kind: 'failed'; reason: 'forbidden' | 'too-large' | 'failed' };

/** Distinct CATALOG sources the envelope references (asset-backed segments excluded — Q11). */
export function referencedFileIdsOf(edl: Edl): string[] {
  return [
    ...new Set(
      edl.tracks.flatMap((t) => t.segments.filter((s) => s.sourceKind !== 'asset').map((s) => s.sourceFileId)),
    ),
  ];
}

function failureOf(err: unknown): VirtualEdlOutcome {
  const shape = err as { problem?: { status?: number }; status?: number };
  const status = shape.problem?.status ?? shape.status;
  if (status === 403) return { kind: 'failed', reason: 'forbidden' };
  if (status === 413) return { kind: 'failed', reason: 'too-large' };
  return { kind: 'failed', reason: 'failed' };
}

export interface VirtualEdlDeps {
  save: (folderId: string, name: string, document: unknown, referencedFileIds: readonly string[]) => Promise<FileEntry>;
  update: (fileId: string, document: unknown, referencedFileIds: readonly string[]) => Promise<void>;
}

/** Save the working edit as a NEW virtual EDL file in `folderId` (also the Save-as-new action). */
export async function saveVirtualEdlAs(
  folderId: string,
  name: string,
  deps: Partial<VirtualEdlDeps> = {},
): Promise<VirtualEdlOutcome> {
  const save = deps.save ?? saveVirtualEdlApi;
  const { edl } = useEditorStore.getState();
  try {
    const document = JSON.parse(serialize(edl)) as unknown;
    const file = await save(folderId, name, document, referencedFileIdsOf(edl));
    useEditorStore.getState().markVirtualSaved(file.id, file.name);
    return { kind: 'saved', file: { id: file.id, name: file.name } };
  } catch (err) {
    return failureOf(err);
  }
}

/** Re-save the bound virtual EDL file IN PLACE (Q8). Refused when the edit is not bound to one. */
export async function resaveVirtualEdl(deps: Partial<VirtualEdlDeps> = {}): Promise<VirtualEdlOutcome> {
  const update = deps.update ?? updateVirtualEdlApi;
  const { edl, virtualFileId, name } = useEditorStore.getState();
  if (!virtualFileId) return { kind: 'refused' };
  try {
    const document = JSON.parse(serialize(edl)) as unknown;
    await update(virtualFileId, document, referencedFileIdsOf(edl));
    useEditorStore.getState().markVirtualSaved(virtualFileId, name ?? 'EDL');
    return { kind: 'saved', file: { id: virtualFileId, name: name ?? 'EDL' } };
  } catch (err) {
    return failureOf(err);
  }
}
