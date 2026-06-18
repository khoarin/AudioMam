# Implementation Plan: Project Framework & Infrastructure (Sprint 0)

**Branch**: `001-project-infrastructure` | **Date**: 2026-06-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-project-infrastructure/spec.md`

## Summary

Sprint 0 stands up the foundation every later sprint plugs into: a hybrid-deployable
(on-premise + cloud) skeleton an authenticated user can sign into and exercise via a trivial
non-audio sample operation, guarded by an automated build/test pipeline, with structured
logging, graceful error handling, a health/readiness check, a feature-flag mechanism, and an
i18n-ready (English + Vietnamese) surface. Technical approach: a .NET 10 / ASP.NET Core back-end
(`src/`) exposing an OpenAPI-first API, a React + TypeScript web client (`apps/`), everything
containerized with Docker (orchestration chosen per environment), and the mandated repository
layout (`docs/ src/ apps/ infrastructure/`) established with the OpenAPI source of truth under
`docs/api/`. The back-end follows **Domain-Driven Design** with a layered (onion) dependency
rule — Domain → Application → Infrastructure/Presentation — so the broader multi-module system
grows as bounded contexts. Persistence is stubbed/in-memory behind domain-owned repository
interfaces; the real database and migrations arrive at Sprint 4.

## Technical Context

**Language/Version**: Back-end C# on .NET 10 (LTS); Web front-end TypeScript 5.x on Node.js 20
(LTS); AI service (later, A-sprints) Python 3.12 — out of scope for Sprint 0.

**Primary Dependencies**: ASP.NET Core (Minimal API + OpenAPI via Swashbuckle), Serilog
(structured logging + correlation enrichment), Microsoft.FeatureManagement (feature flags),
ASP.NET Core HealthChecks; React 19 + Vite + TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`,
CSS-first theme), TanStack Query (server state), react-i18next (i18n), `class-variance-authority`
for component variants, react-error-boundary; Zustand is added for global client state when the
editor/workspace sprints need it. ffmpeg is the planned audio engine from Sprint 1 (not used in
Sprint 0).

**Storage**: Sprint 0 uses in-memory/stub persistence behind a repository abstraction. Planned
database from Sprint 4: PostgreSQL (cross-platform for hybrid deploy, strong Unicode/Vietnamese
full-text search). The `infrastructure/<db-type>/migration/` structure is created empty in
Sprint 0.

**Testing**: Back-end xUnit + FluentAssertions; front-end Vitest + React Testing Library;
end-to-end Playwright for the authenticated sample-operation path. Sprint 0 ships ≥1 automated
test plus 1 documented manual scenario (constitution Principle I).

**Target Platform**: Linux containers (Docker) deployable to both on-premise and cloud from the
same image (FR-011); modern evergreen browsers for the web client.

**Project Type**: Web application — multi-module monorepo with a back-end API (`src/`) and a
front-end SPA (`apps/`), structured to accommodate the broader system (FR-012).

**Back-end Architecture**: Domain-Driven Design with a layered/onion dependency rule. The
**Domain** layer holds entities, value objects, aggregates, domain services, and
repository/port interfaces, and depends on nothing. **Application** holds use cases / application
services and orchestrates the domain. **Infrastructure** implements the domain's ports
(persistence, external integrations). **Presentation** (the ASP.NET Core API host) wires
everything via dependency injection. Dependencies point inward only (Presentation/Infrastructure
→ Application → Domain). Each later module is a **bounded context** with its own Domain model.

**Performance Goals**: Sample operation returns within 5s of initiation (SC-003); sustain ≥10
concurrent authenticated users without degradation (SC-007). Real-time audio latency targets are
deferred to Sprint 1+ (the audio PoC).

**Constraints**: Single deployable build runs on-prem and in cloud with no code changes (FR-011);
UTF-8/Unicode correct end-to-end so Vietnamese text round-trips through services and storage
without corruption — localization (en/vi user-facing strings) is a **front-end-only** concern, and
the back-end returns stable, locale-independent codes/keys (FR-013); OpenAPI-first contracts under
`docs/api/`
(constitution VI); feature-flag gating (FR-008); structured logging with correlation IDs (FR-006);
health/readiness endpoint (FR-014); hardcoded single-credential auth built as a pluggable boundary
for later SSO (FR-003).

**Scale/Scope**: 10 concurrent users for Sprint 0; broader multi-module system overall; larger
load targets deferred to Hardening (H1).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Gate | Status |
| --- | --- | --- | --- |
| I | Independently Testable Increments | Sprint 0 ships ≥1 automated test + 1 manual scenario for the authenticated sample-operation path; demoable end-to-end on staging | PASS |
| II | Verified Against Standard Sample Media | Sprint 0 sample operation is non-audio → no audio fixtures required; standard PCM/BWF/MPEG1L2 fixtures apply from Sprint 1 | PASS (N/A this sprint) |
| III | Feature Flags & Zero Regression | Feature-flag mechanism delivered (FR-008); CI gate blocks merges that break build/tests (FR-005) | PASS |
| IV | Non-Destructive Editing | No editing in Sprint 0 | PASS (N/A this sprint) |
| V | Performance Budgets as Acceptance Gates | SC-003 (5s) and SC-007 (10 users) are acceptance criteria; real-time latency gate is Sprint 1's PoC | PASS |
| VI | Repository Architecture & API-First Contracts | `docs/ src/ apps/ infrastructure/` established; OpenAPI authored in `docs/api/` as source of truth | PASS |
| VII | Living Documentation & Constitution Upkeep | Plan, research, data-model, OpenAPI contract, and quickstart produced; doc-sync is in the Definition of Done | PASS |

**Result**: No violations. Complexity Tracking not required.

> Forward-looking note (not a Sprint 0 violation): the AI stream will introduce a Python service
> alongside the .NET core. This is explicitly sanctioned by the constitution's Platform Constraints
> ("AI is a standalone, asynchronous service"), so the polyglot boundary is justified by design and
> isolated behind a job-queue interface. Recorded here for traceability, not for Sprint 0.

## Project Structure

### Documentation (this feature)

```text
specs/001-project-infrastructure/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   └── audiomam-api.openapi.yaml   # Design-time contract (canonical copy lives in docs/api/)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

The repository follows the constitution's mandated four-directory layout (Principle VI). Sprint 0
establishes the structure; later modules extend it rather than reshape it (FR-012).

```text
docs/
├── api/
│   └── audiomam-api.openapi.yaml   # OpenAPI source of truth (auth, sample op, health)
└── architecture/                   # foundational architecture/design notes

src/                                # .NET 10 back-end solution — Domain-Driven Design (onion layers)
├── AudioMam.Domain/                # innermost; depends on nothing
│   ├── Identity/                   # Sprint 0 bounded context: AuthorizedUser, Session (aggregate)
│   │   └── Ports/                  # repository/port interfaces owned by the domain
│   ├── Sample/                     # SampleOperationResult (value object) + domain rules
│   └── SharedKernel/               # cross-context value objects (e.g., Locale, CorrelationId)
├── AudioMam.Application/           # use cases / application services; depends on Domain only
│   ├── Auth/                       # sign-in / sign-out use cases
│   └── Sample/                     # run-sample-operation use case
├── AudioMam.Infrastructure/        # implements Domain ports; depends on Application + Domain
│   ├── Persistence/                # in-memory/stub repositories (Sprint 4: real DB adapters)
│   └── Auth/                       # hardcoded-credential authenticator (pluggable for SSO)
└── AudioMam.Api/                   # Presentation host (ASP.NET Core); composition root via DI
    ├── Endpoints/                  # sign-in, sample operation, health/readiness, features
    ├── FeatureFlags/               # feature-flag wiring (Microsoft.FeatureManagement)
    └── Observability/              # Serilog config, correlation-id middleware, health checks
                                    # (no server-side localization — UTF-8 correctness only)

apps/
└── web/                            # React + TypeScript (Vite) web client
    ├── src/
    │   ├── features/auth/          # sign-in screen + session handling
    │   ├── features/sample/        # trigger sample operation, show result
    │   ├── i18n/                   # react-i18next config + en/vi message catalogs
    │   └── lib/                    # API client, feature-flag access, error display
    ├── tests/                      # Vitest + React Testing Library
    └── e2e/                        # Playwright: authenticated sample-operation path

infrastructure/
├── docker/                         # Dockerfiles (api, web) + docker-compose for dev/staging
├── ci/                             # pipeline definition (build + test gate)
└── postgres/                       # planned DB type folder (Sprint 4)
    └── migration/                  # migration scripts (empty in Sprint 0)

tests/                              # back-end test projects (constitution Principle VI)
└── AudioMam.Tests/                 # xUnit + FluentAssertions (unit + API integration tests)
```

> Note: per constitution Principle VI (v1.3.0), back-end test projects live under the top-level
> `tests/` directory. Front-end unit tests and Playwright e2e stay co-located under `apps/web`.

**Structure Decision**: Web-application monorepo using the constitution-mandated top-level layout
(`docs/ src/ apps/ infrastructure/`). The back-end is a layered .NET solution under `src/`; the web
client is a Vite React app under `apps/web`; container, CI, and database-migration assets live under
`infrastructure/`; the canonical OpenAPI contract lives under `docs/api/`. This intentionally
replaces the plan template's stock example trees to comply with Principle VI. The `src/` solution
is organized by DDD onion layers (Domain ← Application ← Infrastructure/Presentation) with the
dependency rule enforced by project references; later modules are added as bounded contexts under
`AudioMam.Domain/<Context>` with matching Application/Infrastructure folders.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.
