import { ApiError, getEdit, getFile, type FileEntry, type MediaFormat } from '@lib/apiClient';
import { edlDocumentSchema } from './editorSchemas';
import { type SourceInfo, useEditorStore } from './editorStore';
import { DEFAULT_PEAK_BUCKETS } from './bringIn';
import { computeSourceAnalysis } from './engine/waveformClient';
import type { DecodedAudio } from './engine/waveform';

/**
 * Open a saved edit into the editor (Sprint 15, feature 023, FR-013/FR-015). Fetches the edit, validates
 * its EDL envelope, then resolves each referenced source through the permission-scoped file endpoint: a
 * source that is deleted or withheld simply fails to resolve and its id is flagged unresolved, while the
 * resolvable segments load normally (the load never fails wholesale). Source resolution is injectable so
 * the flow is unit-tested without the network.
 *
 * After the edit is loaded, each resolvable source is decoded and its waveform peaks + stereo-phase are
 * computed and cached (parity with the bring-in path) so the loaded segments render their waveform
 * immediately — display-only analysis is never persisted, so it MUST be recomputed on open.
 */

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';
const SUPPORTED: ReadonlySet<MediaFormat> = new Set(['pcm_wav', 'bwf', 'mpeg1_layer2']);

export interface OpenEditDeps {
  resolveSource?: (id: string) => Promise<FileEntry>;
  /** Injected decode for tests (production computes peaks off the main thread via the worker). */
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>;
  bucketCount?: number;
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
  /** Sources that resolved WITH decodable media — their waveforms are computed after load. */
  const decodable: Array<{ id: string; format: MediaFormat }> = [];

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
        if (file.media && SUPPORTED.has(file.media.format)) {
          decodable.push({ id: sourceId, format: file.media.format });
        }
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

  // Recompute each source's waveform peaks + phase so the loaded segments draw (display-only, never
  // persisted). Best-effort per source: a decode failure just leaves that segment without a waveform
  // and never breaks the load. Runs in parallel; peaks fill in as each source resolves.
  const buckets = deps.bucketCount ?? DEFAULT_PEAK_BUCKETS;
  const { setSourcePeaks, setSourcePhase } = useEditorStore.getState();
  await Promise.all(
    decodable.map(async ({ id: sourceId, format }) => {
      try {
        const url = `${API_BASE}/files/${sourceId}/media`;
        const { peaks, phaseInverted } = await computeSourceAnalysis(url, format, buckets, deps.decode);
        setSourcePeaks(sourceId, peaks);
        setSourcePhase(sourceId, phaseInverted);
      } catch {
        /* leave this source without a waveform — the segment still loads (FR-015) */
      }
    }),
  );
}
