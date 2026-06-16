// Maps stable, locale-independent back-end error codes to i18n message keys (FR-013/FR-007).
// The back-end never returns translated strings; the client owns localization.
export function errorCodeToI18nKey(code: string | undefined): string {
  switch (code) {
    case 'auth.invalid_credentials':
      return 'errors.auth.invalid_credentials';
    case 'auth.invalid_request':
      return 'errors.auth.invalid_request';
    case 'server.unexpected_error':
      return 'errors.server.unexpected_error';
    default:
      return 'errors.unknown';
  }
}
