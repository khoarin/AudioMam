import type { FileEntry, MediaFormat } from '@lib/apiClient';
import { useEditorStore } from './editorStore';
import type { DecodedAudio } from './engine/waveform';
import { computeSourceAnalysis } from './engine/waveformClient';

/**
 * Bring-in orchestration (Sprint 15, feature 023, FR-001/FR-008): add a catalog file to the current
 * edit as a whole-file segment, then decode it and compute the waveform peaks so the segment draws.
 * Append semantics — never replaces the edit (FR-004). Decode is injectable so the flow is unit-
 * tested without Web Audio; production uses the reused Sprint-9 decode path.
 */

/** The subset of a catalog file the editor needs to bring it in (a drag payload carries just this). */
export type BringInFile = Pick<FileEntry, 'id' | 'name' | 'media'>;

const base = import.meta.env.VITE_API_BASE ?? '/api';
const SUPPORTED: ReadonlySet<MediaFormat> = new Set(['pcm_wav', 'bwf', 'mpeg1_layer2']);
/** Base peak resolution; the renderer draws at most one bar per few CSS pixels. */
export const DEFAULT_PEAK_BUCKETS = 2_048;

/** A source that cannot be brought into the editor (no media, or an unsupported format). */
export class UnsupportedSourceError extends Error {
  readonly reason: 'empty' | 'format';
  constructor(reason: 'empty' | 'format') {
    super(reason === 'empty' ? 'The entry has no audio to open.' : 'Unsupported audio format.');
    this.name = 'UnsupportedSourceError';
    this.reason = reason;
  }
}

export interface BringInDeps {
  decode?: (url: string, format: MediaFormat) => Promise<DecodedAudio>;
  bucketCount?: number;
}

/**
 * Add `file` to the edit and load its waveform. Throws `UnsupportedSourceError` synchronously (before
 * any change) when the entry has no media or an unsupported format, so the caller can show a
 * localized message and leave the current edit intact (FR-005).
 */
export async function bringInFile(file: BringInFile, deps: BringInDeps = {}): Promise<void> {
  if (!file.media) throw new UnsupportedSourceError('empty');
  if (!SUPPORTED.has(file.media.format)) throw new UnsupportedSourceError('format');

  const { addSource, setSourcePeaks, setSourcePhase } = useEditorStore.getState();
  addSource({
    id: file.id,
    durationMs: file.media.durationMs,
    sampleRateHz: file.media.sampleRateHz,
    name: file.name,
    format: file.media.format,
    channels: file.media.channels,
  });

  const url = `${base}/files/${file.id}/media`;
  const buckets = deps.bucketCount ?? DEFAULT_PEAK_BUCKETS;
  // Off the main thread by default (SC-006); tests inject `decode` for a deterministic main-thread run.
  const { peaks, phaseInverted } = await computeSourceAnalysis(url, file.media.format, buckets, deps.decode);
  setSourcePeaks(file.id, peaks);
  setSourcePhase(file.id, phaseInverted);
}
