# Quickstart Validation: Data Model Completion (Sprint 8)

Runnable scenarios proving the feature end-to-end (UI → service → storage has no UI this sprint;
"end-to-end" = HTTP contract → PostgreSQL). Contracts:
[catalog-data-api.openapi.yaml](contracts/catalog-data-api.openapi.yaml); entities:
[data-model.md](data-model.md); seed ids are documented in the `V4` migration header.

## Prerequisites

```bash
# 1. Infra up (PostgreSQL + Flyway applies V1..V4, then API)
docker compose -f infrastructure/docker/docker-compose.yml up -d --build

# 2. Sign in (Sprint-0 credential; cookie jar for subsequent calls)
curl -c cookies.txt -X POST http://localhost:8080/auth/login \
  -H "Content-Type: application/json" -d '{"username":"admin","password":"admin"}'
```

Automated suites (test-first; all must be green):

```bash
dotnet test tests/AudioMam.Tests   # unit + Testcontainers integration + contract tests
```

## Scenario 1 — P1: file entry create → defaults → browse → read-back (SC-001)

```bash
# Create a folder, then a file supplying ONLY a name (Vietnamese diacritics on purpose)
curl -b cookies.txt -X POST http://localhost:8080/folders \
  -H "Content-Type: application/json" -d '{"name":"Chương trình"}'          # → folder id F
curl -b cookies.txt -X POST http://localhost:8080/folders/{F}/files \
  -H "Content-Type: application/json" -d '{"name":"Bản tin sáng"}'          # → file id X
```

**Expected**: `201` with `ownerId` = seeded user, `groupId` = Default group, `categoryId` =
Uncategorized, `statusId` = `New`. Then:

```bash
curl -b cookies.txt http://localhost:8080/folders/{F}/contents   # files[] contains X
curl -b cookies.txt http://localhost:8080/files/{X}              # every field intact, diacritics uncorrupted
```

Repeat the same `POST /folders/{F}/files` with `"Bản tin sáng"` (and with a case/diacritic
variant like `"BẢN TIN SÁNG"`) → `409` duplicate-name conflict (FR-003); the same name in a
*different* folder succeeds. Creating a folder at nesting level 4 → rejected (max depth 3,
FR-017).

Restart the API container and repeat the two reads → identical results (SC-002). Soft-delete the
folder (`DELETE /folders/{F}`) → `GET /files/{X}` returns `404`; the rows remain in PostgreSQL
with `is_deleted = true` (no restore endpoint exists — clarification 4). Re-creating a file named
`"Bản tin sáng"` in a new folder of the same name succeeds (soft-deleted entries don't block
reuse).

**Manual test note (constitution I)**: `create folder "Chương trình" + file "Bản tin sáng" (name
only) → read back: owner/group/category/status defaulted, text intact after restart`.

## Scenario 2 — P2: reference data round-trip & integrity (SC-002/SC-003)

```bash
curl -b cookies.txt http://localhost:8080/statuses                # 4 fixed statuses, New=initial
curl -b cookies.txt -X POST http://localhost:8080/categories \
  -d '{"name":"Tin tức"}'                                         # root node → id C1
curl -b cookies.txt -X POST http://localhost:8080/categories \
  -d '{"name":"Thời sự","parentId":"{C1}"}'                       # child → id C2
curl -b cookies.txt http://localhost:8080/categories             # tree returns C1 ▸ C2 intact
```

**Expected failures (clear ProblemDetails codes, nothing stored)**:

- `POST /folders/{F}/files` with a random `categoryId` → `422 catalog.reference.unknown`.
- `DELETE /categories/{C1}` while `C2` exists → `409 catalog.category.in_use`; same after a file
  references `C2`. Deleting the seeded Uncategorized node → `409`.
- `POST /categories` with a sibling-duplicate name differing only by case/diacritic composition
  → `409`.

## Scenario 3 — P3: permission allow/deny matrix (SC-004)

Exercised primarily by the automated contract-test matrix (multi-user auth is out of scope, so
tests seed extra users/groups at the repository level and assert every (actor, action) outcome:
owner all-allow; member read-allow/delete-deny; non-member all-deny with no content in the
response; child inheritance; explicit child override; multi-group union).

Manual spot-check via the API (single user = owner ⇒ allow):

```bash
curl -b cookies.txt -X PUT http://localhost:8080/folders/{F}/access \
  -H "Content-Type: application/json" \
  -d '{"grants":[{"groupId":"{DEFAULT_GROUP}","rights":["browse","read"]}]}'   # 204 (owner)
curl -b cookies.txt http://localhost:8080/folders/{F}/access                   # grant echoed back
```

**Expected**: owner operations never denied; `PUT /access` with an empty `rights` array → `400`;
`PUT /access` referencing an unknown group → `422`.

## Scenario 4 — performance guard (SC-006/SC-007)

Integration test seeds ~10k file entries across a depth-3 tree, then asserts
`GET /folders/{id}/contents` on a 100-item folder completes < 2 s, and 10 concurrent
authenticated callers complete a mixed folder/file/reference workload without errors.

## Done when

- All automated suites green (unit, integration, contract, architecture).
- Scenarios 1–3 pass manually against the compose stack.
- `docs/api/audiomam-api.openapi.yaml` matches the shipped endpoints (contract merged).
- Feature flag `Catalog` off ⇒ all new endpoints return the flag-disabled response (Principle III).

## Validation record (2026-07-06)

- Automated: full back-end suite green — **223 tests** (domain/application units incl. the
  FolderAccessPolicy matrix; Testcontainers contract suites for files, reference data, and the
  SC-004 allow/deny matrix; `CatalogPerformanceTests` SC-006/SC-007 gates; `CatalogFlagOffTests`).
- Manual (constitution Principle I, `sample input → expected result`): V4 applied to the dev
  database via **real Flyway** (`baseline -baselineVersion=3` + `migrate` → v4); Scenarios 1–3
  executed against the locally-run API — **25/25 checks passed**, including: folder
  `Chương trình` + file `Bản tin sáng` (name only) → owner/Default group/Uncategorized/`New`
  defaulted, diacritics intact; case-variant duplicate → 409; depth 4 → 400 `depth_exceeded`
  (max 3); unknown category → 422; in-use/system category delete → 409; owner grant PUT/GET
  round-trip; empty rights → 400 `invalid_grant`; folder delete cascade hides the file (404)
  with the row retained (`is_deleted = true`). File `Bản tin phục hồi` read back intact after an
  **API process restart** (SC-002).
