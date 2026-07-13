import { BASE } from './base';
import { throwProblem } from './http';

// --- Search (Sprint 13, feature 021) — shapes mirror docs/api/audiomam-api.openapi.yaml ---

export interface SearchResult {
  fileId: string;
  folderId: string;
  name: string;
  /** Withheld (null) when the caller may browse but not read the containing folder. */
  title: string | null;
  folderPath: string;
  // Sprint 14 (feature 022) columns. StatusCode is browse-level; the rest are read-level (null for
  // browse-only folders). The client shows/hides columns locally from this permitted set.
  statusCode?: string | null;
  importedAt?: string | null;
  airAt?: string | null;
  durationMs?: number | null;
  format?: string | null;
  author?: string | null;
  editor?: string | null;
  source?: string | null;
  keywords?: string[] | null;
}

export interface SearchResponse {
  results: SearchResult[];
  hasMore: boolean;
}

/** Which date the date-range filter targets (Sprint 14, feature 022 FR-006). */
export type SearchDateField = 'import' | 'air';

/** Structured search filters (Sprint 14, feature 022 FR-005–FR-008). Duration is whole SECONDS on
 * the wire; the client parses mm:ss and the API converts to milliseconds for the domain. */
export interface SearchFilters {
  nameContains?: string;
  titleContains?: string;
  dateField?: SearchDateField;
  dateFrom?: string;
  dateTo?: string;
  durationFromSec?: number;
  durationToSec?: number;
}

/** True when at least one filter constrains the search (FR-008). */
export function searchFiltersActive(filters?: SearchFilters): boolean {
  if (!filters) return false;
  return Boolean(
    filters.nameContains ||
      filters.titleContains ||
      (filters.dateField && (filters.dateFrom || filters.dateTo)) ||
      filters.durationFromSec != null ||
      filters.durationToSec != null,
  );
}

/** A result sort (Sprint 14, feature 022 FR-011). `field` is a column key or `relevance`. */
export interface ResultSort {
  field: string;
  direction: 'asc' | 'desc';
}

/** The user's standing result-view preference — visible columns + sort (Sprint 14, FR-012). */
export interface ResultViewPreference {
  columns: string[];
  sort: ResultSort;
}

/**
 * Advanced full-text search across file metadata (Sprint 13, extended by Sprint 14). The query may
 * carry boolean operators (AND/OR/NOT/"phrases"); optional filters narrow by name/title/date/duration.
 * Matching is diacritic- and case-insensitive, permission-scoped server-side. Pass a query of ≥ 3
 * characters (FR-013) or at least one active filter; the popup gates on this before calling.
 */
export async function searchFiles(
  query: string,
  filters?: SearchFilters,
  sort?: ResultSort,
): Promise<SearchResponse> {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (filters?.nameContains) params.set('nameContains', filters.nameContains);
  if (filters?.titleContains) params.set('titleContains', filters.titleContains);
  if (filters?.dateField && (filters.dateFrom || filters.dateTo)) {
    params.set('dateField', filters.dateField);
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.set('dateTo', filters.dateTo);
  }
  if (filters?.durationFromSec != null) params.set('durationFromSec', String(filters.durationFromSec));
  if (filters?.durationToSec != null) params.set('durationToSec', String(filters.durationToSec));
  if (sort && sort.field !== 'relevance') {
    params.set('sortField', sort.field);
    params.set('sortDirection', sort.direction);
  }

  const res = await fetch(`${BASE}/search?${params.toString()}`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchResponse;
}

/** The caller's standing result-view preference, or the server's fixed default (Sprint 14, FR-012). */
export async function getSearchPreferences(): Promise<ResultViewPreference> {
  const res = await fetch(`${BASE}/search/preferences`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as ResultViewPreference;
}

/** Persist the caller's standing result-view preference (Sprint 14, FR-012). */
export async function setSearchPreferences(view: ResultViewPreference): Promise<ResultViewPreference> {
  const res = await fetch(`${BASE}/search/preferences`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(view),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as ResultViewPreference;
}

/** The re-runnable search definition a profile (and history entry) stores (Sprint 14, FR-013). The
 * client owns this envelope; the server keeps it opaque and returns it verbatim. */
export interface SearchDefinitionPayload {
  version: number;
  query: string;
  filters?: SearchFilters;
  sort?: ResultSort;
  columns?: string[];
}

/** A saved search profile (Sprint 14, feature 022 FR-013). Private per user. */
export interface SearchProfile {
  id: string;
  name: string;
  definition: SearchDefinitionPayload;
  createdAt: string;
  updatedAt: string;
}

export async function listSearchProfiles(): Promise<SearchProfile[]> {
  const res = await fetch(`${BASE}/search/profiles`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchProfile[];
}

/** Save a configured search as a named profile; re-using a name upserts it (FR-013). */
export async function saveSearchProfile(
  name: string,
  definition: SearchDefinitionPayload,
): Promise<SearchProfile> {
  const res = await fetch(`${BASE}/search/profiles`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, definition }),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchProfile;
}

export async function renameSearchProfile(id: string, name: string): Promise<SearchProfile> {
  const res = await fetch(`${BASE}/search/profiles/${id}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchProfile;
}

export async function deleteSearchProfile(id: string): Promise<void> {
  const res = await fetch(`${BASE}/search/profiles/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) await throwProblem(res);
}

/** One search-history entry (Sprint 14, feature 022 FR-016). */
export interface SearchHistoryEntry {
  id: string;
  definition: SearchDefinitionPayload;
  executedAt: string;
}

/** The caller's history, bucketed into rolling windows (Sprint 14, FR-016). */
export interface SearchHistoryResponse {
  today: SearchHistoryEntry[];
  last7Days: SearchHistoryEntry[];
  last30Days: SearchHistoryEntry[];
}

export async function getSearchHistory(): Promise<SearchHistoryResponse> {
  const res = await fetch(`${BASE}/search/history`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SearchHistoryResponse;
}

/** Record a committed search into history; an identical consecutive one coalesces (FR-017). */
export async function recordSearch(definition: SearchDefinitionPayload): Promise<void> {
  const res = await fetch(`${BASE}/search/history`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(definition),
  });
  if (!res.ok) await throwProblem(res);
}

export async function clearSearchHistory(): Promise<void> {
  const res = await fetch(`${BASE}/search/history`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) await throwProblem(res);
}
