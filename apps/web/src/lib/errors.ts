// Maps stable, locale-independent back-end error codes to i18n message keys (FR-013/FR-007).
// The back-end never returns translated strings; the client owns localization.
export function errorCodeToI18nKey(code: string | undefined): string {
  switch (code) {
    case 'auth.invalid_credentials':
      return 'errors.auth.invalid_credentials';
    case 'auth.invalid_request':
      return 'errors.auth.invalid_request';
    case 'catalog.folder.duplicate_name':
      return 'errors.catalog.duplicate_name';
    case 'catalog.folder.invalid_name':
      return 'errors.catalog.invalid_name';
    case 'catalog.folder.depth_exceeded':
      return 'errors.catalog.depth_exceeded';
    case 'catalog.folder.not_found':
      return 'errors.catalog.not_found';
    case 'catalog.access.denied':
      return 'errors.catalog.access_denied';
    case 'workspaces.duplicate_name':
      return 'shell.workspaces.errors.duplicate_name';
    case 'workspaces.invalid_name':
      return 'shell.workspaces.errors.invalid_name';
    case 'workspaces.limit_reached':
      return 'shell.workspaces.errors.limit_reached';
    case 'workspaces.snapshot_too_large':
      return 'shell.workspaces.errors.snapshot_too_large';
    case 'workspaces.not_found':
      return 'shell.workspaces.errors.not_found';
    case 'workspaces.invalid_update':
      return 'shell.workspaces.errors.invalid_update';
    case 'server.unexpected_error':
      return 'errors.server.unexpected_error';
    default:
      return 'errors.unknown';
  }
}
