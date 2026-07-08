# Quickstart — File Operations (017)

Validation guide: how to run the feature end-to-end and prove each user story. Contracts:
[contracts/file-operations.openapi.yaml](contracts/file-operations.openapi.yaml) · Data model:
[data-model.md](data-model.md) · Decisions: [research.md](research.md).

## Prerequisites

```powershell
# 1. Database (applies migrations V2–V6 on a fresh volume)
docker compose -f infrastructure/docker/docker-compose.yml up -d

# 2. API (FileOps + Media flags on in Development appsettings)
dotnet run --project src/AudioMam.Api

# 3. Web client
cd apps/web; pnpm install; pnpm dev
```

Sign in with the Sprint 0 credential. Sample media: `tests/AudioMam.Tests/TestData/samples/`
(PCM/BWF/MP2 — regenerate via `generate-samples.ps1` if missing). Seed two folders (e.g. `Kho A`,
`Kho B`) and import `sample-bwf.wav` into `Kho A` before the scenarios.

## Automated test commands

```powershell
# Backend — all suites (contract tests use Testcontainers; Docker must be running)
dotnet test tests/AudioMam.Tests

# Backend — this feature only
dotnet test tests/AudioMam.Tests --filter "FullyQualifiedName~FileOperation|FullyQualifiedName~FileLink|FullyQualifiedName~TrashRestore|FullyQualifiedName~CopyFidelity"

# Front end
cd apps/web; pnpm test          # vitest run (catalog/browser suites incl. selection/fileActions/trash)
```

Expected: all green; the pre-existing suites (browse modes, import, preview, folder ops,
workspaces) pass unchanged (SC-007).

## Manual validation scenarios (one per user story)

### US1 — Rename (P1)
1. In the File browser, right-click the imported file → **Rename** → enter `Bản tin sáng.wav`.
2. Expected: new name shows in all three display modes and in the Folder panel tree; still there
   after sign-out/sign-in. Renaming to an existing live name in the folder is refused with the
   duplicate-name message; the Vietnamese name renders intact everywhere.

### US2 — Move (P2)
1. Select the file in `Kho A` → **Move…** → pick `Kho B` in the destination picker.
2. Expected: gone from `Kho A`, listed in `Kho B`; preview plays identically. A multi-move where
   one name already exists in `Kho B` moves the rest and reports the blocked file with a reason
   in the outcome report.

### US3 — Trash & restore (P3)
1. Create link first (makes a blocked item): link one file into `Kho B`. Multi-select three files
   in `Kho A` (Ctrl-click), one being the linked root → **Delete** → confirm.
2. Expected: two files vanish from browser + tree; the linked root stays, reported "blocked —
   linked elsewhere". Select the **Trash node** (bottom of the Folder panel tree): the two files
   list with original folder and deletion time.
3. **Restore** one → it reappears in `Kho A` with metadata and audio intact. Delete `Kho A`
   (after removing links), then try restoring the second file → refused with "original folder
   deleted".

### US4 — Copy (P4)
1. File → **Copy…** → destination `Kho B`, mode **Metadata + media**; repeat with
   **Metadata only**; copy once into the *same* folder.
2. Expected: full copy previews identically to the source (BWF sample — Principle II);
   metadata-only copy shows the empty-file badge with title/category carried and status = initial;
   same-folder copy is auto-named `… (2)` and the used name is reported. Renaming the copy leaves
   the original untouched.

### US5 — Link (P5)
1. File in `Kho A` → **Link…** → destination `Kho B`.
2. Expected: the file appears in `Kho B` with the link badge; preview from `Kho B` plays the root's
   audio; rename the root in `Kho A` → `Kho B` shows the new name after refresh. The link row
   offers only preview + **Remove link**; removing it leaves the root untouched. Attempting to
   trash the root while linked is refused (US3 step 1 already showed this). Moving the root into
   `Kho B` auto-replaces its own link (one row remains, reported).

### Permissions spot-check (FR-012)
With a programmatic non-owner member (contract-test territory, `MediaPermissionMatrixTests`
extension): write-only grant can rename/move but cannot trash (403); delete grant governs trash,
restore, and trash listing visibility. Denied operations change nothing.

## Feature flag check

Set `Features:FileOps=false` → all new endpoints return the flag-disabled response and the UI
hides file actions and the Trash node; existing Sprint 8/9 behavior is unaffected (constitution
III).

## Documentation sync (Definition of Done)

- Merge the contract fragment into `docs/api/audiomam-api.openapi.yaml` (new paths, `FileEntry.linkId`,
  `TrashEntry`, error-code table, changed DELETE `/folders/{id}` and create/import name checks).
- Update `docs/architecture/overview.md` (file operations, links, trash read model).
- Manual UI checklist for this feature via `/speckit-checklist` before acceptance.
