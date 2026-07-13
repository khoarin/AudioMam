import type { EditExportResult, MediaFormat } from '@lib/apiClient';
import {
  ApiError,
  exportEditDownload as apiExportEditDownload,
  exportEditToWatchFolder as apiExportEditToWatchFolder,
} from '@lib/apiClient';
import type { Edl } from './engine/edlModel';
import {
  EmptyEditError,
  ExportTooLargeError,
  UnresolvedSourceError,
  renderEditToWav,
  type SourceResolver,
} from './engine/renderEdit';
import { EXPORT_EXTENSION, type ExportFormat } from './exportTypes';

/**
 * Editor export orchestration (feature 029 US1). Ties the client render to the delivery endpoint:
 * refuse an un-exportable edit up front → render the EDL to a PCM WAV master (reusing the same source
 * resolution as playback) → upload for transcode → save the returned rendition to the device.
 * Deps are injectable so the flow is unit/component-testable without Web Audio or the network.
 */

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

/** A stable, localizable reason an export could not be produced. */
export type ExportErrorReason =
  | 'empty'
  | 'unresolved-source'
  | 'too-large'
  | 'transcode-failed'
  | 'sink-unavailable'
  | 'failed';

/** The visible stage of an in-progress export (US3 / FR-011). */
export type ExportStage = 'rendering' | 'uploading';

/** Cross-cutting run options: progress reporting and cancellation (US3). */
export interface ExportRunOptions {
  signal?: AbortSignal;
  onStage?: (stage: ExportStage) => void;
}

/** True when an error is a user cancellation (aborted fetch) rather than a failure. */
export function isCancellation(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Just the slice of editor state an export needs (read-only). */
export interface ExportContext {
  edl: Edl;
  name: string;
  sourceInfo: Readonly<Record<string, { format?: string } | undefined>>;
  unresolvedSourceIds: Iterable<string>;
  /** The saved edit's id, when saved — the watch-folder export's audit target (best-effort). */
  savedId?: string | null;
}

export interface ExportDeps {
  render?: (edl: Edl, resolve: SourceResolver) => Promise<Uint8Array>;
  upload?: (master: Blob, format: ExportFormat, name: string, signal?: AbortSignal) => Promise<Blob>;
  save?: (blob: Blob, filename: string) => void;
}

/** Build the same `{url, format}` source resolver playback uses (null ⇒ inaccessible). */
export function buildResolver(sourceInfo: ExportContext['sourceInfo']): SourceResolver {
  return (id) => {
    const format = sourceInfo[id]?.format as MediaFormat | undefined;
    return format ? { url: `${API_BASE}/files/${id}/media`, format } : null;
  };
}

/** Map any thrown error to a stable reason for i18n messaging. */
export function toExportErrorReason(error: unknown): ExportErrorReason {
  if (error instanceof EmptyEditError) return 'empty';
  if (error instanceof UnresolvedSourceError) return 'unresolved-source';
  if (error instanceof ExportTooLargeError) return 'too-large';
  if (error instanceof ApiError && error.problem.code === 'catalog.media.transcode_failed') return 'transcode-failed';
  if (error instanceof ApiError && error.problem.code === 'catalog.export.sink_unavailable') return 'sink-unavailable';
  return 'failed';
}

/** Trigger a browser "save" of a rendition blob via a transient object-URL anchor. */
function saveToDevice(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Render the current edit and download it in `format`. Rejects (before any render) when the edit is
 * empty or references an unresolved/forbidden source (FR-010); otherwise renders, uploads for
 * transcode, and saves the rendition as `<name>.<ext>`.
 */
export async function downloadExport(
  ctx: ExportContext,
  format: ExportFormat,
  deps: ExportDeps = {},
  opts: ExportRunOptions = {},
): Promise<void> {
  const render = deps.render ?? renderEditToWav;
  const upload = deps.upload ?? apiExportEditDownload;
  const save = deps.save ?? saveToDevice;

  // Refuse an inaccessible edit before spending a render (FR-010) — mirrors renderEdit's own guard.
  const unresolved = Array.from(ctx.unresolvedSourceIds);
  if (unresolved.length > 0) throw new UnresolvedSourceError(unresolved[0]);

  opts.onStage?.('rendering');
  const wav = await render(ctx.edl, buildResolver(ctx.sourceInfo));
  opts.onStage?.('uploading');
  const master = new Blob([wav as BlobPart], { type: 'audio/wav' });
  const rendition = await upload(master, format, ctx.name, opts.signal);
  save(rendition, `${ctx.name}.${EXPORT_EXTENSION[format]}`);
}

export interface WatchFolderDeps {
  render?: (edl: Edl, resolve: SourceResolver) => Promise<Uint8Array>;
  upload?: (master: Blob, format: ExportFormat, name: string, editId?: string, signal?: AbortSignal) => Promise<EditExportResult>;
}

/**
 * Render the current edit and export it to the configured watch folder in `format`. Refuses (before
 * any render) on an inaccessible edit; otherwise renders, uploads for transcode + atomic drop-folder
 * write, and returns the written base name + delivered format. Audits the saved edit when saved.
 */
export async function watchFolderExport(
  ctx: ExportContext,
  format: ExportFormat,
  deps: WatchFolderDeps = {},
  opts: ExportRunOptions = {},
): Promise<EditExportResult> {
  const render = deps.render ?? renderEditToWav;
  const upload = deps.upload ?? apiExportEditToWatchFolder;

  const unresolved = Array.from(ctx.unresolvedSourceIds);
  if (unresolved.length > 0) throw new UnresolvedSourceError(unresolved[0]);

  opts.onStage?.('rendering');
  const wav = await render(ctx.edl, buildResolver(ctx.sourceInfo));
  opts.onStage?.('uploading');
  const master = new Blob([wav as BlobPart], { type: 'audio/wav' });
  return upload(master, format, ctx.name, ctx.savedId ?? undefined, opts.signal);
}
