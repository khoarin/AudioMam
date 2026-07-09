import { ApiError, getEdit, getFile, type FileEntry } from '@lib/apiClient';
import { edlDocumentSchema } from './editorSchemas';
import { type SourceInfo, useEditorStore } from './editorStore';

/**
 * Open a saved edit into the editor (Sprint 15, feature 023, FR-013/FR-015). Fetches the edit, validates
 * its EDL envelope, then resolves each referenced source through the permission-scoped file endpoint: a
 * source that is deleted or withheld simply fails to resolve and its id is flagged unresolved, while the
 * resolvable segments load normally (the load never fails wholesale). Source resolution is injectable so
 * the flow is unit-tested without the network.
 */

export interface OpenEditDeps {
  resolveSource?: (id: string) => Promise<FileEntry>;
}

export async function openEdit(id: string, deps: OpenEditDeps = {}): Promise<void> {
  const edit = await getEdit(id);
  const document = edlDocumentSchema.parse(edit.document);
  const resolve = deps.resolveSource ?? getFile;

  const sourceIds = [
    ...new Set(document.tracks.flatMap((track) => track.segments.map((s) => s.sourceFileId))),
  ];

  const sourceNames: Record<string, string> = {};
  const sourceInfo: Record<string, SourceInfo> = {};
  const unresolvedSourceIds: string[] = [];

  await Promise.all(
    sourceIds.map(async (sourceId) => {
      try {
        const file = await resolve(sourceId);
        sourceNames[sourceId] = file.name;
        sourceInfo[sourceId] = {
          name: file.name,
          format: file.media?.format,
          sampleRateHz: file.media?.sampleRateHz,
          channels: file.media?.channels,
          durationMs: file.media?.durationMs,
        };
      } catch (error) {
        // Missing (404) or withheld (403) source → flag it; any other error also flags rather than
        // failing the whole load (FR-015).
        if (error instanceof ApiError || error instanceof Error) unresolvedSourceIds.push(sourceId);
        else throw error;
      }
    }),
  );

  useEditorStore.getState().loadDocument(document, {
    id: edit.id,
    name: edit.name,
    unresolvedSourceIds,
    sourceNames,
    sourceInfo,
  });
}
