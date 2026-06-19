# Contract: Editor flag via existing `GET /features`

**No new or changed HTTP API.** This sprint adds **one feature-flag entry**; the existing endpoint and
its response shape are unchanged, so no `docs/api/` OpenAPI change is required (Principle VI).

## Endpoint (existing — reused unchanged)

`GET /api/features` → `200 OK`, `application/json`

Returns the list of feature flags and their runtime state (already implemented in
`src/AudioMam.Api/FeatureFlags/FeatureEndpoints.cs`; `AllowAnonymous`).

```jsonc
[
  { "name": "SampleBanner", "enabled": false },
  { "name": "Catalog",      "enabled": true  },
  { "name": "Editor",       "enabled": false }   // ← the only addition this sprint
]
```

Response item shape (unchanged — matches `FeatureFlag` in `apps/web/src/lib/apiClient.ts`):

| Field | Type | Notes |
|-------|------|-------|
| `name` | `string` | flag name |
| `enabled` | `boolean` | runtime state from `FeatureManagement` config |

## The only back-end change (FR-011)

Add one value under `FeatureManagement` in `src/AudioMam.Api/appsettings.json`:

```jsonc
"FeatureManagement": {
  "SampleBanner": false,
  "Catalog": true,
  "Editor": false          // off by default; toggle on staging/demo to make the editor the home
}
```

- **No new endpoint, no new back-end code, no new DTO.** `Microsoft.FeatureManagement` enumerates the
  config; the endpoint already serializes whatever flags exist.
- Default **off** so the unfinished editor never reaches the shipping UI (Principle III, SC-004).
  Flipping it to `true` (config/env, no rebuild) makes the editor the default post-login home.

## Front-end consumption

- Existing client `getFeatures(): Promise<FeatureFlag[]>` is reused as-is.
- New hook `useFeatureFlag(name: 'Editor'): { enabled: boolean; isPending: boolean }` — a TanStack
  Query wrapper (server state only; cached; no store). `AppRoot` reads it to pick the initial shell.
- Flag **off / unresolved** → render the **Management folder view** (never a blank/editor-leaking
  state). Flag **on** → render the immersive **Editor app shell** as the home.
