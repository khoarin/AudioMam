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
  // Sprint 14 (feature 022) columns — permission-gated, all optional on the wire.
  statusCode: z.string().nullish(),
  importedAt: z.string().nullish(),
  airAt: z.string().nullish(),
  durationMs: z.number().nullish(),
  format: z.string().nullish(),
  author: z.string().nullish(),
  editor: z.string().nullish(),
  source: z.string().nullish(),
  keywords: z.array(z.string()).nullish(),
});

export const searchResponseSchema = z.object({
  results: z.array(searchResultSchema),
  hasMore: z.boolean(),
});

export type SearchResultParsed = z.infer<typeof searchResultSchema>;
export type SearchResponseParsed = z.infer<typeof searchResponseSchema>;
