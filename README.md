# AudioMam

Multi-platform audio editing system. This repository contains the **Sprint 0 foundation**
(complete — see [specs/001-project-infrastructure/](specs/001-project-infrastructure/)) and
**Sprint 1 — Data Model & Folder Management** *(in progress — see
[specs/002-data-model-folder-management/](specs/002-data-model-folder-management/) and the
[architecture overview](docs/architecture/overview.md))*.

> **Sprint 1 status:** the Catalog **domain + application** layers (folders, file/metadata model,
> permissions) and their unit tests are implemented. The PostgreSQL/Dapper persistence, Flyway
> migrations, and HTTP endpoints are being wired next — so the Catalog API is **not yet callable**,
> but the unit tests run today (`dotnet test`).

## Repository layout (constitution Principle VI)

| Directory | Contents |
| --- | --- |
| `docs/` | Documentation; `docs/api/` = OpenAPI source of truth. |
| `src/` | .NET 10 back-end (Domain-Driven Design; bounded contexts under `AudioMam.Domain/`). |
| `apps/` | Front-end (`apps/web` = React + TypeScript / Vite). |
| `infrastructure/` | Docker, CI, and database migrations (`infrastructure/postgres/migration/`). |
| `tests/` | Back-end test projects (`AudioMam.Tests`). |

## Prerequisites

- **.NET 10 SDK**
- **Node.js 20 + pnpm** (`corepack enable`) — for the web client
- **Docker + Docker Compose** — for the local PostgreSQL database and (soon) the Testcontainers
  integration tests. Optional today; required once the Sprint 1 persistence layer lands.

## Run locally

### Option A — Full stack via Docker Compose (recommended)

Brings up **PostgreSQL → Flyway (migrate/seed) → API → web** in the right order:

```bash
docker compose -f infrastructure/docker/docker-compose.yml up --build
```

- Web: http://localhost:5173 — sign in and run the sample operation
- API: http://localhost:5080
- PostgreSQL: `localhost:5432` (db `audiomam`, user `audiomam`, password `ChangeMe!Sprint1`)
- The `flyway` service applies the versioned SQL in `infrastructure/postgres/migration/` and then
  exits; the API only starts after it succeeds. *(That folder is empty until the Sprint 1 schema
  migrations land, so Flyway currently reports "no migrations" — expected.)*

### Option B — Back-end + web directly (no database needed for today's surface)

```bash
# Back-end (Development profile → http://localhost:5080, https://localhost:7072)
# Port 5080 matches the Vite proxy (apps/web/vite.config.ts) and the Docker setup.
dotnet run --project src/AudioMam.Api

# Front-end (http://localhost:5173, proxies /api to the back-end)
pnpm -C apps/web install
pnpm -C apps/web dev
```

Default Sprint 0 credentials: **`admin` / `ChangeMe!Sprint0`** (override via `Auth:Username` /
`Auth:Password`, e.g. env vars `Auth__Username` / `Auth__Password`).

### Local database without the full stack

To run just PostgreSQL (e.g. for back-end work against a real DB):

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d postgres
# apply migrations on demand (idempotent; no-op until migration scripts exist):
docker compose -f infrastructure/docker/docker-compose.yml run --rm flyway migrate
```

The API reads its connection string from **`ConnectionStrings:Catalog`** (env var
`ConnectionStrings__Catalog`); the compose file sets it to the `postgres` service. Example for a
local run:

```bash
ConnectionStrings__Catalog="Host=localhost;Port=5432;Database=audiomam;Username=audiomam;Password=ChangeMe!Sprint1" \
  dotnet run --project src/AudioMam.Api
```

## Test

```bash
# Back-end — unit + (soon) integration tests. Unit tests run anywhere.
dotnet test src/AudioMam.slnx

# Front-end unit tests
pnpm -C apps/web test

# End-to-end (requires both servers + browsers)
pnpm -C apps/web exec playwright install
pnpm -C apps/web e2e
```

**Test layers (back-end, per the testing constitution):**

- **Unit** — Domain & Application tests run with no infrastructure (fast; the primary safety net).
  These cover the Sprint 1 Catalog domain/use-cases today.
- **Integration** — repository/API tests run against a **real PostgreSQL via Testcontainers**
  (needs Docker running). These arrive with the Sprint 1 persistence layer; `dotnet test` will spin
  the container up automatically.

## More

- Sprint 0 spec/plan: [specs/001-project-infrastructure/](specs/001-project-infrastructure/)
- Sprint 1 spec/plan/tasks: [specs/002-data-model-folder-management/](specs/002-data-model-folder-management/)
  ([quickstart validation](specs/002-data-model-folder-management/quickstart.md))
- API contract: [docs/api/audiomam-api.openapi.yaml](docs/api/audiomam-api.openapi.yaml)
- CI gate: [docs/architecture/ci-gate.md](docs/architecture/ci-gate.md)
- Engineering standards: [.specify/memory/](.specify/memory/) — main constitution + back-end,
  back-end testing, and front-end companion constitutions
