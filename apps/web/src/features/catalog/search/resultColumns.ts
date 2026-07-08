import type { ResultViewPreference, SearchResult } from '@lib/apiClient';
import { formatMmSs } from './duration';

/**
 * The result columns the user can show and sort by (Sprint 14, feature 022 FR-010/FR-011). `sortField`
 * is set only for columns the server can sort by; the rest render but are not sortable headers. Order
 * here is the canonical display order — a saved column selection is re-ordered to match.
 */
export interface ResultColumnDef {
  key: string;
  /** The API sort field, when this column is sortable. */
  sortField?: string;
  render: (result: SearchResult) => string;
}

function formatDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

export const RESULT_COLUMNS: readonly ResultColumnDef[] = [
  { key: 'name', sortField: 'name', render: (r) => r.name },
  { key: 'title', sortField: 'title', render: (r) => r.title ?? '' },
  { key: 'folder', render: (r) => r.folderPath },
  { key: 'status', sortField: 'status', render: (r) => r.statusCode ?? '' },
  { key: 'importDate', sortField: 'importDate', render: (r) => formatDate(r.importedAt) },
  { key: 'airDate', sortField: 'airDate', render: (r) => formatDate(r.airAt) },
  {
    key: 'duration',
    sortField: 'duration',
    render: (r) => (r.durationMs != null ? formatMmSs(Math.round(r.durationMs / 1000)) : ''),
  },
  { key: 'format', sortField: 'format', render: (r) => r.format ?? '' },
  { key: 'author', render: (r) => r.author ?? '' },
  { key: 'editor', render: (r) => r.editor ?? '' },
  { key: 'source', render: (r) => r.source ?? '' },
  { key: 'keywords', render: (r) => (r.keywords ?? []).join(', ') },
];

/** The Sprint 13 fixed default view — mirrors the server's default (FR-012). */
export const DEFAULT_VIEW: ResultViewPreference = {
  columns: ['name', 'title', 'folder'],
  sort: { field: 'relevance', direction: 'asc' },
};

/** Resolve the visible column definitions for a saved selection, in canonical order. */
export function visibleColumns(keys: readonly string[]): ResultColumnDef[] {
  return RESULT_COLUMNS.filter((column) => keys.includes(column.key));
}
