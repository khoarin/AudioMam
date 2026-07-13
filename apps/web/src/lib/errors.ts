// Maps stable, locale-independent back-end error codes to i18n message keys (FR-013/FR-007).
// The back-end never returns translated strings; the client owns localization.
const CODE_TO_KEY: Record<string, string> = {
  'auth.invalid_credentials': 'errors.auth.invalid_credentials',
  'auth.invalid_request': 'errors.auth.invalid_request',
  'catalog.folder.duplicate_name': 'errors.catalog.duplicate_name',
  'catalog.folder.invalid_name': 'errors.catalog.invalid_name',
  'catalog.folder.depth_exceeded': 'errors.catalog.depth_exceeded',
  'catalog.folder.not_found': 'errors.catalog.not_found',
  'catalog.access.denied': 'errors.catalog.access_denied',
  'catalog.file.duplicate_name': 'errors.catalog.file_duplicate_name',
  'catalog.file.invalid_name': 'errors.catalog.file_invalid_name',
  'catalog.file.not_found': 'errors.catalog.file_not_found',
  'catalog.file.linked': 'errors.catalog.file_linked',
  'catalog.file.restore_folder_deleted': 'errors.catalog.restore_folder_deleted',
  'catalog.file.name_exhausted': 'errors.catalog.name_exhausted',
  'catalog.link.duplicate': 'errors.catalog.link_duplicate',
  'catalog.link.same_folder': 'errors.catalog.link_same_folder',
  'catalog.link.not_found': 'errors.catalog.link_not_found',
  'catalog.folder.contains_linked_files': 'errors.catalog.folder_contains_linked_files',
  // Sprint 11 (feature 018) — AM metadata, status & history
  'catalog.file.invalid_metadata': 'errors.catalog.invalid_metadata',
  'catalog.file.trashed': 'errors.catalog.file_trashed',
  'catalog.file.status_protected': 'errors.catalog.status_protected',
  'catalog.reference.unknown': 'errors.catalog.reference_unknown',
  'catalog.media.unsupported_format': 'errors.media.unsupported_format',
  'catalog.media.corrupt_content': 'errors.media.corrupt_content',
  'catalog.media.too_large': 'errors.media.too_large',
  'catalog.media.invalid_request': 'errors.media.invalid_request',
  'catalog.media.name_exhausted': 'errors.media.name_exhausted',
  'catalog.media.no_media': 'errors.media.no_media',
  // Sprint 12 (feature 019) — delivery (download / export)
  'catalog.media.transcode_failed': 'errors.delivery.transcode_failed',
  'catalog.export.sink_unavailable': 'errors.delivery.sink_unavailable',
  // Sprint 13 (feature 021) — search
  'catalog.search.query_too_short': 'errors.catalog.search_query_too_short',
  network: 'errors.media.network',
  'workspaces.duplicate_name': 'shell.workspaces.errors.duplicate_name',
  'workspaces.invalid_name': 'shell.workspaces.errors.invalid_name',
  'workspaces.limit_reached': 'shell.workspaces.errors.limit_reached',
  'workspaces.snapshot_too_large': 'shell.workspaces.errors.snapshot_too_large',
  'workspaces.not_found': 'shell.workspaces.errors.not_found',
  'workspaces.invalid_update': 'shell.workspaces.errors.invalid_update',
  // Sprint 15 (feature 023) — editor saved edits
  'editor.edit.not_found': 'editor.edits.errors.not_found',
  'editor.edit.name_conflict': 'editor.edits.errors.name_conflict',
  'editor.edit.limit_reached': 'editor.edits.errors.limit_reached',
  'editor.invalid_request': 'editor.edits.errors.invalid_request',
  'server.unexpected_error': 'errors.server.unexpected_error',
};

export function errorCodeToI18nKey(code: string | undefined): string {
  return (code && CODE_TO_KEY[code]) || 'errors.unknown';
}
