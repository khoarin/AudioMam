# Contracts — feature 016

**No new or shape-changed endpoints.** The single contract-relevant change is a documented
ordering guarantee:

- Folder listings (`GET /folders`, `GET /folders/{id}/contents` → `folders` array) are returned
  in Vietnamese-aware alphabetical order (ICU locale `vi`), ascending, id as tiebreaker — the
  same rule the `files` array already documents since feature 015.

Apply by editing the descriptions in `docs/api/audiomam-api.openapi.yaml` (source of truth) in
the same change set as the query adjustment (constitution Principle VI / spec FR-008).
