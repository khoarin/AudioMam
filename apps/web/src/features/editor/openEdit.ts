import { ApiError, getEdit, getFile, getVirtualEdl, type FileEntry, type MediaFormat } from '@lib/apiClient';
import { type EdlDocument, edlDocumentSchema } from './editorSchemas';
import { type SourceInfo, useEditorStore } from './editorStore';
import { DEFAULT_PEAK_BUCKETS } from './bringIn';
import { computeSourceAnalysis } from './engine/waveformClient';
import type { DecodedAudio } from './engine/waveform';
import { sourceMediaUrl } from './engine/assetSources';

/**
 * Open a saved edit — or, since Sprint 22 (feature 032 US4), a VIRTUAL EDL catalog file — into the
 * editor (FR-013/FR-015 / 032 FR-012). Fetches the envelope, validates it, then resolves each
 * referenced CATALOG source through the permission-scoped file endpoint: a deleted or withheld
 * source simply fails to resolve and its id is flagged unresolved, while the resolvable segments
 * load normally (the load never fails wholesale). ASSET-backed segments (a merge bounce,
 * `sourceKind: "asset"`) resolve via the editor's asset surface instead — never through `getFile`.
 * Source resolution is injectable so the flow is unit-tested without the network.
 *
 * After the edit is loaded, each resolvable source is decoded and its waveform peaks + stereo-phase
 * are computed and cached (parity with the bring-in path) so the loaded segments render immediately.
 */

const SUPPORTED: ReadonlySet<MediaFormat> = new Set(['pcm_wav', 'bwf', 'mpeg1_layer2']);

export interface OpenEditDeps {
  resolveSource?: (id: string) => Promise<FileEntry>;
  /** Injected decode for tests (production computes peaks off the main thread via the worker). */
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>;
  bucketCount?: number;
}

interface LoadTarget {
  document: EdlDocument;
  /** Private saved-edit binding (Sprint 15), when the envelope came from /editor/edits. */
  savedId?: string;
  /** Virtual EDL file binding (feature 032 US4), when it came from /files/{id}/edl. */
  virtualFileId?: string;
  name: string;
}

async function loadResolvedDocument(target: LoadTarget, deps: OpenEditDeps): Promise<void> {
  const resolve = deps.resolveSource ?? getFile;
  const segments = target.document.tracks.flatMap((track) => track.segments);
  const fileSourceIds = [
    ...new Set(segments.filter((s) => s.sourceKind !== 'asset').map((s) => s.sourceFileId)),
  ];
  const assetSourceIds = [
    ...new Set(segments.filter((s) => s.sourceKind === 'asset').map((s) => s.sourceFileId)),
  ];

  const sourceNames: Record<string, string> = {};
  const sourceInfo: Record<string, SourceInfo> = {};
  const unresolvedSourceIds: string[] = [];
  /** Sources that resolved WITH decodable media — their waveforms are computed after load. */
  const decodable: Array<{ id: string; format: MediaFormat }> = [];

  await Promise.all(
    fileSourceIds.map(async (sourceId) => {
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
        // failing the whole load (FR-015 / 032 FR-012 — a missing source is REPORTED, never silent).
        if (error instanceof ApiError || error instanceof Error) unresolvedSourceIds.push(sourceId);
        else throw error;
      }
    }),
  );

  // Asset sources (merge bounces) stream from the editor's asset surface; loadDocument registers
  // them in the asset registry, so `sourceMediaUrl` routes their decode below. Always PCM WAV.
  for (const assetId of assetSourceIds) {
    sourceInfo[assetId] = { name: 'Merged', format: 'pcm_wav' };
    decodable.push({ id: assetId, format: 'pcm_wav' });
  }

  useEditorStore.getState().loadDocument(target.document, {
    id: target.savedId ?? '',
    name: target.name,
    unresolvedSourceIds,
    virtualFileId: target.virtualFileId ?? null,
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
        const url = sourceMediaUrl(sourceId);
        const { peaks, phaseInverted } = await computeSourceAnalysis(url, format, buckets, deps.decode);
        setSourcePeaks(sourceId, peaks);
        setSourcePhase(sourceId, phaseInverted);
      } catch {
        /* leave this source without a waveform — the segment still loads (FR-015) */
      }
    }),
  );
}

/** Open a private saved edit (Sprint 15, /editor/edits). */
export async function openEdit(id: string, deps: OpenEditDeps = {}): Promise<void> {
  const edit = await getEdit(id);
  const document = edlDocumentSchema.parse(edit.document);
  await loadResolvedDocument({ document, savedId: edit.id, name: edit.name }, deps);
}

export interface OpenVirtualEdlDeps extends OpenEditDeps {
  /** Injected envelope fetch for tests. */
  fetchDocument?: (fileId: string) => Promise<{ document: unknown }>;
}

/**
 * Open a VIRTUAL EDL catalog file (feature 032 US4, FR-012): fetch its stored envelope, restore the
 * exact edit, and bind the editor to the file so Save re-saves it IN PLACE (Q8). The file's own
 * name labels the edit; a missing referenced source is reported via the unresolved notice.
 */
export async function openVirtualEdl(fileId: string, deps: OpenVirtualEdlDeps = {}): Promise<void> {
  const fetchDocument = deps.fetchDocument ?? getVirtualEdl;
  const resolve = deps.resolveSource ?? getFile;
  const { document: raw } = await fetchDocument(fileId);
  const document = edlDocumentSchema.parse(raw);
  const name = await resolve(fileId).then((f) => f.name).catch(() => 'EDL');
  await loadResolvedDocument({ document, virtualFileId: fileId, name }, deps);
}
