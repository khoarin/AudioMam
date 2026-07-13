import { MAX_TAKE_BYTES } from './engine/recorder';

/**
 * Shared editor-export types/constants (spec 029). The two delivery renditions map 1:1 to the
 * back-end `TranscodeFormat` (`mp3` → Mp3, `bwf` → BroadcastWav). Format and destination are chosen
 * independently (full matrix), so these are orthogonal to where the file goes.
 */

/** A delivery rendition an editor export can target. */
export type ExportFormat = 'mp3' | 'bwf';

/** Where an export is delivered. */
export type ExportDestination = 'download' | 'watch-folder';

/** The rendered master is bounded by the same 2 GiB media cap imports and recordings enforce (FR-014). */
export const MAX_EXPORT_BYTES = MAX_TAKE_BYTES;

/** File extension for a rendition (the server sets the authoritative one; used for the download hint). */
export const EXPORT_EXTENSION: Record<ExportFormat, string> = { mp3: 'mp3', bwf: 'wav' };
