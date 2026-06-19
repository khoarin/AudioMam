import { z } from 'zod';

/**
 * Client-side folder-name validation (the single source of truth for the create/rename forms, §XIV).
 * Mirrors the domain's basic rules (non-empty, trimmed, ≤255). Sibling-uniqueness and depth are
 * server rules surfaced as error codes — the client does not duplicate them. The message is an i18n key.
 */
export const folderNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'errors.catalog.name_required')
    .max(255, 'errors.catalog.invalid_name'),
});

export type FolderNameValues = z.infer<typeof folderNameSchema>;
