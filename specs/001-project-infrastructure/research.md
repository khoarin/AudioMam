# Phase 0 Research: Project Framework & Infrastructure (Sprint 0)

This document records the technology and approach decisions for the Sprint 0 foundation. Each
entry follows: **Decision / Rationale / Alternatives considered**. Decisions are scoped to make
the skeleton work while generalizing for the broader system (FR-012).

## 1. Back-end stack

- **Decision**: C# on .NET 10 (LTS), ASP.NET Core with Minimal APIs.
- **Rationale**: The bulk of the system (file/folder management, metadata, status lifecycle,
  search, auth, watch-folder XML export, Dalet/Netia format compatibility) is API- and data-heavy
  — ASP.NET Core's strength. It is first-class for OpenAPI, structured logging, hybrid Linux
  container deploy, and Unicode/i18n. It also matches the team's existing .NET expertise, which is
  the lowest-risk path to a reliable foundation.
- **Alternatives considered**: Node.js/NestJS (one language with the front-end, but weaker fit for
  heavy file/metadata back-office and less team familiarity); Java/Spring Boot (capable but heavier
  and no team advantage); Go (lean deploys but a smaller ecosystem for rich business/media apps).

## 1a. Back-end architecture — Domain-Driven Design (onion layers)

- **Decision**: Structure the .NET back-end with DDD using an onion/clean-architecture dependency
  rule across four projects: `AudioMam.Domain` (entities, value objects, aggregates, domain
  services, and repository/port interfaces — depends on nothing), `AudioMam.Application` (use cases
  / application services — depends on Domain only), `AudioMam.Infrastructure` (implements Domain
  ports: persistence, external integrations), and `AudioMam.Api` (presentation host / composition
  root). Dependencies point inward only. Each later module is modeled as a **bounded context**
  under the Domain (e.g., Identity, Files, Search, Editing), with a shared kernel for genuinely
  cross-context value objects.
- **Rationale**: The system is large and multi-module (FR-012) with rich domain rules coming
  (file/metadata lifecycle, EDL editing, status state machine). DDD keeps business logic isolated
  and testable, makes the Sprint 0 repository seam a natural domain port, and lets modules grow as
  independent bounded contexts without a big-ball-of-mud. It composes cleanly with the existing
  repository abstraction (persistence swapped in at Sprint 4) and the pluggable auth boundary.
- **Alternatives considered**: Transaction-script / layered CRUD over an ORM (simpler short-term but
  poor fit for the editing engine's domain complexity and prone to anemic models); a single-project
  service (fast to start, but the dependency rule and bounded contexts can't be enforced and rework
  grows with the system). Sprint 0 ships only the Identity + Sample contexts, but establishes the
  layering so later sprints extend it (constitution VI/VII).

## 2. AI stream language (forward-looking, not Sprint 0)

- **Decision**: Implement the AI features (noise reduction, silence detection, Vietnamese STT) as
  a separate Python 3.12 service introduced at the A-sprints, behind a job-queue interface.
- **Rationale**: The ML/audio ecosystem (STT, noise reduction) is Python-native; the constitution
  already mandates AI run as a standalone asynchronous service, so a polyglot boundary there is by
  design, not a violation. No AI work occurs in Sprint 0.
- **Alternatives considered**: Forcing AI into .NET (poor model/library availability); embedding AI
  in the core service (violates the standalone-service constraint and couples deploy/runtime).

## 3. Front-end stack

- **Decision**: React 19 + TypeScript, built with Vite. Styling: **Tailwind CSS v4** (CSS-first
  `@theme` tokens via `@tailwindcss/vite`). Server state: **TanStack Query**; global client state:
  **Zustand** (added when needed). Component variants via `class-variance-authority`; render-error
  boundary via `react-error-boundary`. These conform to constitution-frontend.md.
- **Rationale**: Largest ecosystem and talent pool, strong fit for the complex real-time
  waveform/multitrack UI coming in later sprints, mature i18n via react-i18next, fast dev loop with
  Vite. (User-selected.)
- **Alternatives considered**: Angular (more opinionated/batteries-included, heavier); Vue (smaller
  ecosystem for specialized audio tooling).

## 4. Packaging & hybrid deployment

- **Decision**: Containerize all services with Docker; the same image deploys to on-prem and cloud.
  Use Docker Compose for local/dev/staging in Sprint 0; defer heavier orchestration (e.g.,
  Kubernetes) to a per-environment choice later.
- **Rationale**: A single container image satisfies FR-011 (run anywhere, no code changes) with the
  least Sprint 0 overhead; Compose is sufficient for a 10-user skeleton while staying K8s-ready.
- **Alternatives considered**: Kubernetes from Sprint 0 (overkill for a 10-user skeleton);
  VM/native install scripts (high risk of on-prem/cloud drift).

## 5. Authentication (Sprint 0)

- **Decision**: A single hardcoded username/password validated server-side, establishing an
  HTTP-only session cookie. The credential check sits behind an `IAuthenticator` abstraction so a
  future SSO/identity-provider implementation can replace it without changing callers.
- **Rationale**: Matches the spec (FR-003: hardcoded single credential, SSO out of scope) while the
  pluggable boundary protects the broader-system scope from later rework (constitution VII).
- **Alternatives considered**: JWT bearer tokens (more moving parts than a single-user skeleton
  needs); building SSO now (explicitly out of scope).

## 6. OpenAPI-first contract authoring

- **Decision**: Author the OpenAPI document by hand as the source of truth under
  `docs/api/audiomam-api.openapi.yaml`; the ASP.NET Core implementation conforms to it, and a CI
  check validates the running app's generated spec against the committed contract.
- **Rationale**: Constitution VI makes `docs/api/` the source of truth and requires the contract to
  be updated in the same change as the implementation. Design-first keeps the front-end and
  back-end aligned against an agreed interface.
- **Alternatives considered**: Code-first generation only (drifts from the "docs/api is source of
  truth" mandate); no contract validation (allows silent drift).

## 7. Structured logging & correlation

- **Decision**: Serilog with JSON output and a correlation-id enricher; middleware assigns/propagates
  a correlation id per request and includes it in every log entry; unhandled errors are caught by
  exception-handling middleware that logs with context and returns a graceful, non-technical message.
- **Rationale**: Satisfies FR-006/FR-007 (timestamp, context, correlation id; graceful messages) and
  is the de-facto .NET structured-logging standard.
- **Alternatives considered**: Built-in `ILogger` only (less structured-sink flexibility); full
  metrics/tracing stack (deferred per clarification — out of scope for Sprint 0).

## 8. Health / readiness

- **Decision**: ASP.NET Core HealthChecks exposing a liveness endpoint and a readiness endpoint;
  readiness reports not-ready when a required dependency is unavailable.
- **Rationale**: FR-014 + the clarified edge case; lets on-prem and cloud deployment targets monitor
  instance health. Lightweight and standard.
- **Alternatives considered**: No health endpoint (breaks hybrid deployment monitoring); full
  metrics/tracing (deferred).

## 9. Feature flags

- **Decision**: Microsoft.FeatureManagement driven by configuration; back-end gates behavior by flag
  and exposes current flag state to the web client so the UI can hide unfinished work.
- **Rationale**: FR-008 + constitution III; configuration-driven flags are simple and environment-
  aware for hybrid deploy.
- **Alternatives considered**: A hosted feature-flag service (unnecessary external dependency for the
  foundation); hand-rolled flags (reinvents a solved problem).

## 10. Internationalization (English + Vietnamese) — front-end only

- **Decision**: Localization lives entirely in the front-end. The web client uses react-i18next with
  en/vi message catalogs and a language switcher; no user-facing strings are hardcoded. The back-end
  does **not** localize: no server-side resource files, no request-locale middleware. The back-end
  is UTF-8/Unicode-correct so Vietnamese text round-trips through services and storage without
  corruption, and it returns stable, locale-independent error codes/keys that the front-end maps to
  localized text.
- **Rationale**: Satisfies FR-013/SC-008 while keeping a single source of translations in the client,
  avoiding duplicated catalogs and locale plumbing on the server. Encoding correctness (the part that
  actually requires back-end support) is preserved; translation (a presentation concern) sits where
  the UI is.
- **Alternatives considered**: Server-side localization with ASP.NET Core resource files + locale
  middleware (duplicates translation responsibility across tiers and adds plumbing with little
  benefit for an API-first system — rejected per this decision); English-only with later retrofit
  (high rework risk given the Vietnamese requirement).

## 11. Persistence (Sprint 0)

- **Decision**: In-memory/stub repositories behind interfaces in `AudioMam.Infrastructure`; no
  database in Sprint 0. The `infrastructure/postgres/migration/` folder is created empty. PostgreSQL
  is the planned database from Sprint 4 (cross-platform for hybrid, strong Unicode/Vietnamese
  full-text search).
- **Rationale**: Matches the clarification (no DB in Sprint 0; DB + migrations at Sprint 4); the
  repository abstraction lets Sprint 4 swap in a real store without reshaping callers.
- **Alternatives considered**: Standing up PostgreSQL now (premature; the data model is Sprint 4
  work); file-based persistence (adds I/O concerns with no Sprint 0 benefit).

## 12. Testing strategy

- **Decision**: xUnit + FluentAssertions (back-end unit/integration), Vitest + React Testing Library
  (front-end), Playwright (one end-to-end test of the authenticated sample-operation path). Sprint 0
  ships ≥1 automated test plus a documented manual scenario.
- **Rationale**: Satisfies constitution I and FR-009; mainstream, well-supported tools per stack.
- **Alternatives considered**: E2E-only (too coarse for fast feedback); no E2E (would not prove the
  full interface→service path the acceptance test requires).

## 13. CI quality gate

- **Decision**: A pipeline that, on every proposed change, restores/builds both back-end and
  front-end, runs all automated tests, validates the OpenAPI contract, and blocks merge to `main` on
  any failure. Pipeline definition lives in `infrastructure/ci/`. GitHub Actions is the recommended
  runner, but the definition is kept host-portable since no git remote is chosen yet.
- **Rationale**: FR-005 + constitution III (zero regression) and the Definition of Done.
- **Alternatives considered**: Manual checks (not enforceable); a specific hosted CI hard-coded
  before the git host is chosen (premature lock-in).

## Resolved unknowns

All Technical Context items are decided; no `NEEDS CLARIFICATION` markers remain. Items intentionally
deferred to later phases (not blocking Sprint 0): availability/uptime SLA (H1), full metrics/tracing,
the concrete database engine confirmation and sizing (Sprint 4 / planning spike), and the final CI
host once a git remote exists.
