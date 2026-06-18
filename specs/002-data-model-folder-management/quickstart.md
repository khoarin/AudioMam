# Quickstart & Validation: Data Model & Folder Management (Sprint 1)

This guide proves Sprint 1 end-to-end: sign in (Sprint 0), then create → read back → soft-delete a
folder tree, create a file with metadata, and verify access control — including a durable-restart
check and Vietnamese round-trip. It maps each step to the spec's acceptance criteria. Implementation
detail lives in [data-model.md](data-model.md), [contracts/catalog-api.openapi.yaml](contracts/catalog-api.openapi.yaml),
and (after `/speckit-tasks`) `tasks.md`.

## Prerequisites

- .NET 10 SDK; Docker (for PostgreSQL and Testcontainers).
- The `Catalog` feature flag enabled in the run profile.
- Connection string `ConnectionStrings:Catalog` pointing at a PostgreSQL instance (dev/staging:
  the compose service under `infrastructure/docker/`).

## Setup

```bash
# 1. Start PostgreSQL + run migrations/seed via the compose Flyway service.
#    - postgres has a healthcheck; the `flyway` service waits for it (depends_on:
#      condition: service_healthy), runs `migrate` (schema + seed scripts), then exits 0.
#    - the `api` service depends_on flyway with condition: service_completed_successfully,
#      so the app only starts once the DB is migrated.
docker compose -f infrastructure/docker/docker-compose.yml up -d
# Run migrations on demand (idempotent — Flyway skips already-applied versions):
docker compose -f infrastructure/docker/docker-compose.yml run --rm flyway migrate

# 2. Run the API (Catalog flag on)
dotnet run --project src/AudioMam.Api
```

## Automated tests (the primary gate — written test-first)

```bash
dotnet test                       # all back-end tests
# Focus areas:
#   tests/AudioMam.Tests/Domain/Catalog          — invariants + FolderAccessPolicy matrix (SC-008)
#   tests/AudioMam.Tests/Application/Catalog      — use-case orchestration (mocked ports)
#   tests/AudioMam.Tests/Infrastructure/Catalog   — Dapper repos vs Testcontainers PostgreSQL
#   tests/AudioMam.Tests/Architecture             — onion dependency rule covers Catalog
```

## Manual validation scenarios

All requests require the Sprint 0 session cookie (`POST /api/auth/login` first). Endpoints and
payloads are defined in the contract.

### Scenario 1 — Folder tree create → read-back (SC-001, US1) — the independent test

1. `POST /api/folders` `{ "name": "Newsroom" }` → 201, note `id` (root).
2. `POST /api/folders` `{ "name": "Politics", "parentId": "<Newsroom id>" }` → 201.
3. `POST /api/folders` `{ "name": "Bulletins", "parentId": "<Politics id>" }` → 201.
4. `GET /api/folders/<Newsroom id>/contents` → `Politics` appears; browse down to `Bulletins`.
   **Expected**: the tree's hierarchy and names match exactly what was created.

### Scenario 2 — Durable across restart (SC-002)

1. Stop and restart the API (and DB container stays up, or restart both — data persists in the
   PostgreSQL volume).
2. `GET /api/folders/<Newsroom id>/contents` again.
   **Expected**: the full tree is returned intact — nothing was lost.

### Scenario 3 — Vietnamese round-trip (SC-003)

1. `POST /api/folders` `{ "name": "Thời sự", "parentId": "<Newsroom id>" }` → 201.
2. `GET` the folder back.
   **Expected**: `Thời sự` returns with diacritics intact (no corruption).
3. `POST /api/folders` `{ "name": "THỜI SỰ", "parentId": "<Newsroom id>" }`
   **Expected**: **409** — case-insensitive, Unicode-normalized uniqueness rejects the duplicate (FR-006).

### Scenario 4 — File with metadata (SC-004, US2)

1. `POST /api/files` `{ "folderId": "<Bulletins id>", "name": "evening-bulletin" }` → 201.
   **Expected**: group/category/status are defaulted (owner's primary group, "Uncategorized",
   initial status); all fields present on read.
2. `GET /api/files/<id>` → all metadata fields intact; `GET /api/folders/<Bulletins id>/contents`
   lists the file.

### Scenario 5 — Soft-delete is recoverable & hides contents (FR-004, US1)

1. `DELETE /api/folders/<Politics id>` → 204.
2. `GET /api/folders/<Newsroom id>/contents`
   **Expected**: `Politics` (and its descendant `Bulletins` + the file) no longer appear.
3. (Restore is Sprint 7 — verify at the data layer that rows are marked deleted, not destroyed.)
4. `POST /api/folders` `{ "name": "Politics", "parentId": "<Newsroom id>" }`
   **Expected**: **201** — the name is reusable after soft-delete (partial unique index).

### Scenario 6 — Access control (SC-005, SC-008, US3)

1. As owner, grant a group read-only on a folder:
   `PUT /api/folders/<id>/access` `{ "subjectType": "group", "subjectId": "<gid>", "rights": ["browse","read"] }` → 204.
2. As a **member** of that group: `GET .../contents` → 200; `DELETE` the folder → **403**.
3. As a **non-member**: any request → **403**, with no content leaked.
4. Child folder with no explicit grants → inherits parent's rights (browse/read allowed, delete denied).
5. As the **owner**: every action → allowed (cannot be locked out).

### Scenario 7 — Performance smoke (SC-006)

1. Seed a folder with ~100 items and a catalog of ~10k files (test fixture).
2. `GET /api/folders/<id>/contents`
   **Expected**: returns within ~2 seconds under normal staging conditions.

## Definition of Done (this feature)

- All scenarios above pass; ≥1 automated test + this manual guide (Principle I).
- `docs/api/audiomam-api.openapi.yaml` updated with the Catalog paths/schemas (Principle VI/VII).
- First migration committed under `infrastructure/postgres/migration/` (Principle VI).
- Architecture test green (onion rule); CI build/test gate green; new work behind the `Catalog` flag.
- A manual UI test checklist is **not** required this sprint (no UI; UI arrives in Sprint 3) —
  the manual scenarios above stand in as the service-level validation.
