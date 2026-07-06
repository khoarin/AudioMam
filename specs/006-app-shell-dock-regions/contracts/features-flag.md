# Contract: Feature flags via existing `GET /features` (Sprint 2)

**No HTTP API change this sprint.** The shell reuses the already-built feature-flag mechanism; this
file documents the unchanged contract the Editor panel depends on.

## Endpoint (unchanged)

`GET /api/features` → `200 OK`

```json
[
  { "name": "SampleBanner", "enabled": false },
  { "name": "Catalog", "enabled": true },
  { "name": "Editor", "enabled": true }
]
```

- Response shape is **unchanged** — an array of `{ name: string, enabled: boolean }`.
- The `Editor` flag already exists in `src/AudioMam.Api/appsettings.json` under `FeatureManagement`
  (no back-end edit required this sprint).

## Client usage (unchanged)

- `useFeatures()` (TanStack Query, `queryKey: ['features']`, `staleTime: Infinity`) wraps
  `getFeatures()` in `@lib/apiClient`.
- `useFeatureFlag('Editor')` → `{ enabled, isPending }`; unresolved/unknown flags default to
  **disabled** (safe default).

## What the shell consumes

| Flag | Used by | Effect |
|---|---|---|
| `Editor` | `EditorPanel` (center region) | on → render `005` mock editor content; off/pending → plain placeholder (FR-015) |

The shell itself is **not** flag-gated (it is the only surface). Only the Editor **panel content** is
gated. Other panels set no flag and always render their placeholder.

## Testing (MSW)

Tests drive the panel by overriding the `GET /api/features` handler (per the existing
`mocks/handlers.ts` pattern) to return `Editor: true` / `Editor: false`, asserting mock content
presence vs. a plain placeholder with **zero** editor markup leakage when off.
