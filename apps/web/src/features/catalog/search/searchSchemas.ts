import { z } from 'zod';

/**
 * Runtime shape of the search response (Sprint 13, feature 021) — validated at the boundary so a
 * contract drift surfaces loudly rather than as an undefined render. Mirrors
 * `SearchResponse`/`SearchResult` in docs/api/audiomam-api.openapi.yaml.
 */
export const searchResultSchema = z.object({
  fileId: z.string(),
  folderId: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  folderPath: z.string(),
});

export const searchResponseSchema = z.object({
  results: z.array(searchResultSchema),
  hasMore: z.boolean(),
});

export type SearchResultParsed = z.infer<typeof searchResultSchema>;
export type SearchResponseParsed = z.infer<typeof searchResponseSchema>;
