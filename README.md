# AudioMam

Multi-platform audio editing system. This repository currently contains the **Sprint 0
foundation** (see [specs/001-project-infrastructure/](specs/001-project-infrastructure/) and the
[architecture overview](docs/architecture/overview.md)).

## Repository layout (constitution Principle VI)

| Directory | Contents |
| --- | --- |
| `docs/` | Documentation; `docs/api/` = OpenAPI source of truth. |
| `src/` | .NET 10 back-end (Domain-Driven Design). |
| `apps/` | Front-end (`apps/web` = React + TypeScript / Vite). |
| `infrastructure/` | Docker, CI, and database migrations. |
| `tests/` | Back-end test projects. |

## Prerequisites

- .NET 10 SDK
- Node.js 20 + pnpm (`corepack enable`)
- (Optional) Docker + Docker Compose

## Run locally (target: working in < 30 min — SC-006)

### Back-end (port 8080)

```bash
cd src
dotnet run --project AudioMam.Api
```

Default Sprint 0 credentials: `admin` / `ChangeMe!Sprint0` (configurable via `Auth:Username` /
`Auth:Password`, e.g. environment variables `Auth__Username` / `Auth__Password`).

### Front-end (port 5173, proxies `/api` to the back-end)

```bash
cd apps/web
pnpm install
pnpm dev
```

Open http://localhost:5173, sign in, and run the sample operation.

### Everything via Docker

```bash
docker compose -f infrastructure/docker/docker-compose.yml up --build
```

## Test

```bash
# Back-end
dotnet test src/AudioMam.slnx

# Front-end unit tests
pnpm -C apps/web test

# End-to-end (requires both servers + browsers)
pnpm -C apps/web exec playwright install
pnpm -C apps/web e2e
```

## More

- API contract: [docs/api/audiomam-api.openapi.yaml](docs/api/audiomam-api.openapi.yaml)
- CI gate: [docs/architecture/ci-gate.md](docs/architecture/ci-gate.md)
- Manual UI test checklist: [specs/001-project-infrastructure/checklists/ui-test.md](specs/001-project-infrastructure/checklists/ui-test.md)
