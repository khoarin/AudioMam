# AudioMam Architecture Overview (Sprint 0 Foundation)

This documents the foundation established in Sprint 0. It is extended (not reshaped) by later
modules per constitution Principle VI/VII.

## Repository layout (constitution Principle VI)

| Directory | Contents |
| --- | --- |
| `docs/` | Documentation; `docs/api/` holds the OpenAPI source of truth. |
| `src/` | .NET back-end solution (DDD onion layers). |
| `apps/` | Front-end code (`apps/web` = React + TypeScript). |
| `infrastructure/` | Docker, CI, and database migration scripts (`postgres/migration/`, empty until Sprint 4). |
| `tests/` | Back-end test projects (`AudioMam.Tests`). |

## Back-end — Domain-Driven Design (onion)

Dependencies point inward only: **Api → Infrastructure → Application → Domain**, with
`Infrastructure`/`Api` implementing the Domain's ports.

| Project | Role |
| --- | --- |
| `AudioMam.Domain` | Entities, value objects, aggregates, and ports. Bounded contexts: **Identity** (`AuthorizedUser`), **Sample** (`SampleOperationResult`); **SharedKernel** (`CorrelationId`). Depends on nothing. |
| `AudioMam.Application` | Use cases: `SignInUseCase`, `RunSampleOperationUseCase`. Depends on Domain only. |
| `AudioMam.Infrastructure` | Adapters implementing Domain ports: `InMemoryUserRepository`, `HardcodedAuthenticator` (stub persistence; real DB at Sprint 4). |
| `AudioMam.Api` | ASP.NET Core host / composition root: endpoints, cookie auth, Serilog logging, correlation + exception middleware, health checks, feature flags. |

## Cross-cutting

- **Auth**: single hardcoded credential (Sprint 0) behind the `IAuthenticator` port (SSO-ready);
  HTTP-only session cookie.
- **Logging**: Serilog JSON + per-request correlation id (`X-Correlation-Id`), enriched into all logs.
- **Errors**: global middleware returns a graceful RFC7807 `Problem` with a stable `code` (the web
  client localizes it); back-end does not translate strings.
- **i18n**: localization is front-end only (react-i18next, en/vi). The back-end is UTF-8-correct.
- **Health**: `/api/health/live` and `/api/health/ready` (readiness reflects dependency status).
- **Feature flags**: `Microsoft.FeatureManagement`; `/api/features` exposes state to the client.

## Deployment

Containerized with Docker (`infrastructure/docker/`); the same image runs on-prem and in cloud
(FR-011). Compose for dev/staging in Sprint 0; orchestration chosen per environment later.

## Deferred (by design)

Audio handling (Sprint 1), real database + migrations (Sprint 4), availability/uptime targets and
load testing (Hardening H1), full metrics/distributed tracing, and the formal CI host choice.
