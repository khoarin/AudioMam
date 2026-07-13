# Contract: EDL Envelope v2 (client-owned)

**Feature**: 024-editor-transport-audition | **Date**: 2026-07-09

**No HTTP/API contract changes this sprint.** The `/api/editor/edits` endpoints (GET list, POST save-upsert, GET/PUT/DELETE by id) and their OpenAPI definition in `docs/api/audiomam-api.openapi.yaml` are **unchanged** — the server stores the EDL as an opaque, size-capped (`EditDocument`, 32 KB) JSON envelope and never parses it. The only "contract" that changes is the **client-owned envelope schema** carried inside `document`, documented here because it is the interface between the front-end engine and previously-saved documents.

This is the source of truth for the front-end engine (`edlModel.ts`) and the Zod validator (`editorSchemas.ts`). See [../data-model.md](../data-model.md) §1–§3 for the full field list and the v1→v2 upgrade.

---

## Envelope schema (v2)

```jsonc
{
  "version": 2,
  "timeline": { "sampleRate": <positive integer, project frames/sec> },
  "tracks": [
    {
      "id": <string>,
      "index": <integer ≥ 0>,
      "segments": [
        {
          "id": <string>,
          "sourceFileId": <catalog.files id>,
          "sourceInFrames": <integer ≥ 0>,
          "sourceOutFrames": <integer > sourceInFrames>,
          "positionFrames": <integer ≥ 0, non-overlapping per track>,
          "polarityInverted": <boolean, optional, default false>   // NEW in v2
        }
      ]
    }
  ]
}
```

**Delta from v1** (feature 023 `contracts/editor-edl.openapi.yaml` component `EditDocument`): adds the optional `segments[].polarityInverted` boolean. Everything else is identical.

## Compatibility rules (client `parse` / Zod)

| Input `version` | Behavior |
|-----------------|----------|
| `2` | Validate as v2. `polarityInverted` optional (defaults `false`). |
| `1` | **Upgrade**: default every segment's `polarityInverted` to `false`, set `version = 2`, validate. (Sprint-15 saved edits reopen cleanly.) |
| other | `InvalidEdlError` — unrecognized/unsupported version (unchanged). |

- **Backward read**: a stored v1 document is always readable (upgraded on load).
- **Forward write**: saving after any edit writes v2. Because the server is opaque and the size cap (32 KB) is unchanged, no server coordination is required.
- **Round-trip**: `parse(serialize(edl))` is identity for v2; `parse(v1Doc)` produces the equivalent v2.

## Validation (well-formed + invariants)

Well-formed JSON within 32 KB (server, unchanged) **plus** the client engine invariants (data-model §1): sample-accurate integer frames, non-degenerate segments (`out > in`), no overlap per track, `positionFrames ≥ 0`, known `version` (1 or 2). `polarityInverted` must be boolean when present; it never affects segment geometry.
