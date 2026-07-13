# Contracts: Editor Punch-Recording, Sentence Re-record & Edit-While-Recording/Playing

**Feature**: 030-editor-punch-live-editing | **Date**: 2026-07-12

## No API delta

This feature introduces **no new or changed HTTP contract** and **no database migration**. Per Principle VI ("any new or changed HTTP/RPC API must have a corresponding OpenAPI definition updated in the same change set"), there is nothing to update in `docs/api/audiomam-api.openapi.yaml` — this file records that determination.

## Existing contracts reused as-is

| Contract | Used for | Where defined |
|---|---|---|
| `POST /api/folders/{id}/files/import` (multipart, `Media` flag) | Saving a kept punch take as a new catalog file (WAV upload; server auto-uniquifies the name) — same path the 028 recorder uses | `docs/api/audiomam-api.openapi.yaml` |
| `GET /api/folders` / `POST /api/folders` (`Catalog` flag) | Client-side find-or-create of the root **"Recordings"** folder (owner-scoped; write rights server-enforced) | `docs/api/audiomam-api.openapi.yaml` |
| `GET /api/files/{id}/media` (`Media` flag) | Streaming the new take source for playback/waveform, like any source | `docs/api/audiomam-api.openapi.yaml` |
| `POST /api/editor/edits` et al. (`Editor` flag) | Saving/loading the re-spliced EDL — the envelope stays **v5**, opaque to the server, ≤ 32 KB | `docs/api/audiomam-api.openapi.yaml` |

## Explicitly NOT used

- `POST /api/files/{id}/media` (Sprint-19 reserved-file attach) — stays dormant; the clarified punch destination is auto-create-only (no destination assignment, no reserved files).

## Client-internal contract (not an HTTP surface)

The punch engine seam is front-end-internal and documented in [data-model.md](../data-model.md) / research §1–§3: pure `punchSchedule.punchProgram(...)`, pure `edlModel.replaceRegionWithRecording(...)`, and the `punchSession` state machine (`idle → preroll → recording → postroll → review`). These are covered by unit/component tests, not OpenAPI.
