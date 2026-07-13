/** API base URL — overridable via VITE_API_BASE, defaults to the same-origin `/api` prefix. */
export const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';
