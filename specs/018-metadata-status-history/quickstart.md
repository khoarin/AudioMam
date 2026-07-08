# Quickstart — AM Form Metadata, File Status & History (018)

Validation guide: prove the feature end-to-end (UI → API → PostgreSQL) with the standard
sample files. Contracts: [contracts/metadata-status-history.openapi.yaml](contracts/metadata-status-history.openapi.yaml);
model: [data-model.md](data-model.md).

## Prerequisites

```powershell
# 1. Database up + migrations (V7 must be applied BEFORE the API starts, or endpoints 500)
docker compose -f infrastructure/docker/docker-compose.yml up -d postgres
docker compose -f infrastructure/docker/docker-compose.yml run --rm flyway migrate

# 2. API (Metadata flag must be true in src/AudioMam.Api/appsettings.json → FeatureManagement)
dotnet run --project src/AudioMam.Api

# 3. Web client
pnpm --dir apps/web install
pnpm --dir apps/web dev
```

Sign in with the Sprint 0 account (`admin` / `admin`). Have at least one imported sample file
(BWF or MPEG1L2 from `tests/AudioMam.Tests/TestData/samples/`) in a folder.

## Automated suites

```powershell
dotnet test                    # domain + application + contract tests (Testcontainers PostgreSQL)
pnpm --dir apps/web test       # Vitest/RTL component tests against MSW handlers
```

Expected: all green, including the new suites (metadata endpoint contract, status rules,
history recording matrix, Info panel form, history dialog) and every pre-existing suite
(Principle III — zero regression).

## Manual scenarios (sample input → expected result)

### 1. AM form — edit & persist (User Story 1)

1. Select the imported sample in the File browser → open the **Info** panel (right inspector).
2. The AM form shows name (read-only), title, group, category, status, description, author,
   editor, keywords, source, language, air date-time, and the technical media fields
   (read-only, matching the import).
3. Edit: title → `Bản tin buổi sáng`, description → any Vietnamese sentence, keywords → add
   `thời sự` and `sáng`, language → Tiếng Việt, air date-time → tomorrow 06:00 local.
4. Save → toast/success; browser row shows the new title on refresh.
5. Reload the app → reopen the form: every value returned intact (diacritics exact).
6. Negative: add duplicate keyword `Thời Sự` → refused (per-file duplicate, case-insensitive);
   1000-char author → field-specific validation error, nothing saved.

### 2. Manual status change + protection (User Story 2)

1. File actions (or AM form) → change status New → Ready → surfaces show Ready after refresh.
2. Change status Ready → OnAir. Now attempt **Delete** (trash) on the file → refused with the
   protected-status reason (`file_status_protected`); the file stays live.
3. Change status OnAir → Archived (free-form transition, allowed) → now trash succeeds.
4. Restore from the Trash node (017) → file back with status Archived.
5. Negative: re-selecting the current status → no change, and no new history entry appears.

### 3. History (User Story 3)

1. File actions → **History** → dialog lists, newest first: restore, trash, the three status
   changes (each with previous → new status), the metadata save from scenario 1 (each changed
   field with previous and new value), and earlier 017/creation events for files created after
   this release.
2. Every entry shows the acting user (`admin`) and a timestamp; reload → identical list.
3. Rename the file (017 Rename) → History shows a rename entry with previous/new name.
4. Move the file to another folder → History shows the move; the status did **not** change.
5. Copy the file → the copy's History contains only its own creation entry.

### 4. Rights & flags

1. Set `FeatureManagement:Metadata` to `false` → restart API: the four new endpoints return
   404, the Info panel shows its placeholder, the History action is absent; all 014–017
   behavior unchanged.
2. Rights matrix (programmatic, in contract tests): read → form+history visible, save/status
   403; write → save/status allowed; no rights → 403/404 with nothing leaked.

## Performance check (SC-005)

With ~100 files in the folder: selecting a file shows the populated AM form, and opening the
History dialog renders entries, each within 2 s (network tab; local Docker Postgres).

**Measured (implementation)**: the AM form reads the already-loaded browse row plus two cached
reference queries (languages, statuses — `staleTime: Infinity`), so opening it costs no new
request in the common case; the history read is one indexed query
(`ix_file_history_file (file_id, occurred_at DESC)`). In the contract suites against local
Testcontainers PostgreSQL, every metadata/status/history endpoint round-trips in single-digit
milliseconds — orders of magnitude inside the 2 s budget at the supported scale (~tens of
events/file). A dedicated timed CI assertion remains low-value at this scale, consistent with
017 T059.
