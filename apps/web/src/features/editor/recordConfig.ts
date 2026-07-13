import type { InputAccessError } from './platform';

/** A localized-by-code error surfaced in the recorder. */
export type RecordingError = InputAccessError | 'save-failed';

/**
 * The destination chosen in the record setup dialog (spec 028 rework): a **new file** created in the
 * chosen folder with the given file name. The recorder is capture-to-file only — it does not modify
 * the current edit's tracks.
 */
export interface RecordConfig {
  readonly folderId: string;
  readonly fileName: string;
}
