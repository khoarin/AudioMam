---
description: "Task list for Project Framework & Infrastructure (Sprint 0)"
---

# Tasks: Project Framework & Infrastructure (Sprint 0)

**Input**: Design documents from `specs/001-project-infrastructure/`

**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (user stories),
[research.md](research.md), [data-model.md](data-model.md),
[contracts/audiomam-api.openapi.yaml](contracts/audiomam-api.openapi.yaml),
[quickstart.md](quickstart.md)

**Tests**: Included — the spec (FR-009) and constitution (Principle I) require ≥1 automated test
plus a documented manual scenario for the authenticated sample-operation path.

**Organization**: Tasks are grouped by user story. Stack: .NET 10 (DDD onion layers) back-end in
`src/`, React + TypeScript (Vite) web client in `apps/web`, Docker + CI in `infrastructure/`,
OpenAPI source of truth in `docs/api/`. Localization is front-end only; the back-end is
UTF-8-correct and returns stable error codes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2, US3
- Exact file paths are included in each task.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Initialize the repository, the mandated structure, and the toolchains.

- [x] T001 Initialize git repository at repo root with a `.gitignore` covering .NET and Node (`/.gitignore`)
- [x] T002 Create the constitution-mandated top-level structure: `docs/api/`, `docs/architecture/`, `src/`, `apps/`, `infrastructure/docker/`, `infrastructure/ci/`, `infrastructure/postgres/migration/`, `tests/`
- [x] T003 Publish the OpenAPI contract as source of truth at `docs/api/audiomam-api.openapi.yaml` (copy of `specs/001-project-infrastructure/contracts/audiomam-api.openapi.yaml`)
- [x] T004 Create the .NET 10 solution `src/AudioMam.sln` with DDD projects `src/AudioMam.Domain`, `src/AudioMam.Application`, `src/AudioMam.Infrastructure`, `src/AudioMam.Api`, and the back-end test project at `tests/AudioMam.Tests` (per constitution Principle VI), wiring project references to enforce the inward dependency rule (Api/Infrastructure → Application → Domain)
- [x] T005 [P] Initialize the React + TypeScript (Vite) app in `apps/web`
- [x] T006 [P] Configure back-end linting/formatting (`.editorconfig` + `dotnet format`) in `src/`
- [x] T007 [P] Configure front-end linting/formatting (ESLint + Prettier) in `apps/web`
- [x] T008 [P] Add Dockerfiles for the API and web client plus `docker-compose.yml` in `infrastructure/docker/`
- [x] T009 [P] Add a `.gitkeep` placeholder to `infrastructure/postgres/migration/` documenting that real migrations begin at Sprint 4

**Checkpoint**: Repo structure, solution, web app, tooling, and container scaffolding exist.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared back-end and front-end scaffolding every user story builds on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [x] T010 Implement environment/configuration management (hybrid-friendly; reads the hardcoded credential and feature flags from config + environment overrides) in `src/AudioMam.Api/appsettings.json` and `src/AudioMam.Api/Configuration/`
- [x] T011 [P] Create the SharedKernel value object `CorrelationId` in `src/AudioMam.Domain/SharedKernel/CorrelationId.cs`
- [x] T012 Bootstrap the ASP.NET Core API host and DI composition root (Minimal API, layer wiring, fail-fast on missing required config) in `src/AudioMam.Api/Program.cs`
- [x] T013 [P] Implement liveness/readiness endpoints (`/health/live`, `/health/ready`; readiness reports not-ready when a required dependency is unavailable) in `src/AudioMam.Api/Observability/HealthEndpoints.cs`
- [x] T014 [P] Implement the feature-flag mechanism (Microsoft.FeatureManagement) and the `GET /features` endpoint in `src/AudioMam.Api/FeatureFlags/`
- [x] T015 Scaffold the front-end app shell — routing, typed API client, and feature-flag access — in `apps/web/src/lib/` and `apps/web/src/App.tsx`
- [x] T016 [P] Set up front-end i18n (react-i18next, English + Vietnamese catalogs, language switcher, UTF-8) in `apps/web/src/i18n/`

**Checkpoint**: Deployable empty skeleton runs (health checks green); user stories can begin.

---

## Phase 3: User Story 1 - Authenticated access to a working skeleton (Priority: P1) 🎯 MVP

**Goal**: An authorized user signs in and triggers the trivial non-audio sample operation,
returning a valid result end to end (interface → service → stub storage).

**Independent Test**: Sign in with valid credentials → trigger the sample operation → receive a
valid result; invalid credentials and unauthenticated requests are rejected.

### Tests for User Story 1 ⚠️ (write first, ensure they FAIL before implementation)

- [x] T017 [P] [US1] Contract/integration test for `POST /auth/login` (success 204 + cookie; invalid 401; malformed 400) against the OpenAPI contract in `tests/AudioMam.Tests/Auth/LoginEndpointTests.cs`
- [x] T018 [P] [US1] Contract/integration test for `GET /sample` (200 with active session; 401 without) in `tests/AudioMam.Tests/Sample/SampleEndpointTests.cs`
- [ ] T019 [P] [US1] Playwright e2e test of the authenticated sample-operation path in `apps/web/e2e/auth-sample.spec.ts`

### Implementation for User Story 1

- [x] T020 [P] [US1] Create the Identity aggregate: `AuthorizedUser` (root) and `Session` entity in `src/AudioMam.Domain/Identity/`
- [x] T021 [P] [US1] Create the `SampleOperationResult` value object in `src/AudioMam.Domain/Sample/SampleOperationResult.cs`
- [x] T022 [P] [US1] Define domain ports `IUserRepository`/`ISessionStore` in `src/AudioMam.Domain/Identity/Ports/`
- [x] T023 [US1] Implement in-memory/stub repository + session store in `src/AudioMam.Infrastructure/Persistence/` (depends on T020, T022)
- [x] T024 [US1] Implement the hardcoded-credential `IAuthenticator` (pluggable boundary for future SSO) in `src/AudioMam.Infrastructure/Auth/HardcodedAuthenticator.cs` (depends on T010, T020)
- [x] T025 [US1] Implement sign-in / sign-out application use cases in `src/AudioMam.Application/Auth/` (depends on T022, T024)
- [x] T026 [US1] Implement the run-sample-operation use case in `src/AudioMam.Application/Sample/RunSampleOperation.cs` (depends on T021)
- [x] T027 [US1] Implement `POST /auth/login` and `POST /auth/logout` endpoints with HTTP-only session cookie in `src/AudioMam.Api/Endpoints/AuthEndpoints.cs` (depends on T025)
- [x] T028 [US1] Implement the session-protected `GET /sample` endpoint in `src/AudioMam.Api/Endpoints/SampleEndpoints.cs` (depends on T026)
- [x] T029 [P] [US1] Build the sign-in screen + session handling in `apps/web/src/features/auth/`
- [x] T030 [P] [US1] Build the sample-operation trigger + result view in `apps/web/src/features/sample/`
- [x] T031 [US1] Document the manual test scenario (sign-in → sample → result) in `specs/001-project-infrastructure/quickstart.md` (scenario 1) and verify it passes

**Checkpoint**: User Story 1 is fully functional and independently testable — this is the MVP.

---

## Phase 4: User Story 2 - Automated quality gate on every change (Priority: P1)

**Goal**: Every proposed change is automatically built and tested; merges to `main` are blocked
when the build, tests, or OpenAPI contract check fail.

**Independent Test**: A passing change → gate green, merge allowed; a change that breaks a test →
gate fails, merge blocked.

### Implementation for User Story 2

- [x] T032 [US2] Author the CI pipeline definition (build + test back-end and front-end, run e2e where feasible) in `infrastructure/ci/pipeline.yml`
- [x] T033 [P] [US2] Add an OpenAPI contract-validation step comparing the running API's generated spec to `docs/api/audiomam-api.openapi.yaml` in `infrastructure/ci/`
- [ ] T034 [US2] Configure the gate to block merges to `main` on any build/test/contract failure (branch protection / required check) and document it in `docs/architecture/ci-gate.md`

**Checkpoint**: The quality gate enforces zero-regression merges (constitution Principle III).

---

## Phase 5: User Story 3 - Diagnosable failures (Priority: P2)

**Goal**: Failures produce structured log entries (timestamp, context, correlation id) and users
receive a graceful, non-technical message instead of an unhandled crash.

**Independent Test**: Trigger a deliberate error → a structured log entry with correlation id is
recorded, and the response is a graceful `Problem` (with a stable `code`) carrying the same
correlation id.

### Tests for User Story 3 ⚠️

- [x] T035 [P] [US3] Test that a failing operation yields a structured log entry (timestamp, context, correlationId) and a graceful `Problem` response in `tests/AudioMam.Tests/Observability/ErrorHandlingTests.cs`

### Implementation for User Story 3

- [x] T036 [US3] Configure Serilog structured (JSON) logging + sinks in `src/AudioMam.Api/Observability/LoggingSetup.cs`
- [x] T037 [US3] Implement correlation-id middleware (assign/propagate per request, enrich all logs) in `src/AudioMam.Api/Observability/CorrelationIdMiddleware.cs` (depends on T011, T036)
- [x] T038 [US3] Implement global exception-handling middleware returning a graceful `Problem` (stable `code`, correlationId) in `src/AudioMam.Api/Observability/ExceptionHandlingMiddleware.cs` (depends on T037)
- [x] T039 [P] [US3] Map back-end error `code`s to localized en/vi messages on the client in `apps/web/src/lib/errors.ts` and the i18n catalogs

**Checkpoint**: All three user stories are independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validation, hardening, and documentation sync.

- [x] T040 [P] Add a front-end unit test for language switching + Vietnamese diacritic rendering in `apps/web/tests/i18n.test.tsx`
- [ ] T041 Run the full [quickstart.md](quickstart.md) validation (scenarios 1–8), including the 10-concurrent-user check (SC-007) and UTF-8 round-trip (SC-008)
- [x] T042 [P] Author foundational architecture notes (DDD layering, bounded contexts, hybrid deploy) in `docs/architecture/overview.md`
- [x] T043 **Documentation sync (constitution Principle VII)**: confirm `docs/api/audiomam-api.openapi.yaml` matches the implementation, architecture docs are current, and reconcile any drift before merge
- [x] T044 **Generate manual UI test checklist (constitution Development Workflow)**: produce a plain-language, step-by-step UI test checklist covering US1–US3 acceptance scenarios + key edge cases for a user to validate in the real UI, saved at `specs/001-project-infrastructure/checklists/ui-test.md` (e.g., via `/speckit-checklist`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — start immediately.
- **Foundational (Phase 2)**: depends on Setup — BLOCKS all user stories.
- **User Stories (Phases 3–5)**: all depend on Foundational. US1 is the MVP; US2 and US3 can then
  proceed in parallel with US1 (different files/areas).
- **Polish (Phase 6)**: depends on the targeted user stories being complete.

### User Story Dependencies

- **US1 (P1)**: after Foundational; no dependency on other stories (the MVP).
- **US2 (P1, CI gate)**: after Foundational; independent of US1/US3 (operates on the repo/pipeline,
  though it becomes most useful once US1 has tests to run).
- **US3 (P2, logging)**: after Foundational; independent and applies app-wide.

### Parallel Opportunities

- Setup: T005–T009 marked [P] run in parallel after T002.
- Foundational: T011, T013, T014, T016 marked [P] run in parallel.
- US1: tests T017–T019 in parallel; domain models T020–T022 in parallel; web T029–T030 in parallel.
- Across stories: once Foundational is done, US1 / US2 / US3 can be staffed in parallel.

---

## Parallel Example: User Story 1

```bash
# Tests first (must fail before implementation):
Task: "Contract/integration test for POST /auth/login in tests/AudioMam.Tests/Auth/LoginEndpointTests.cs"
Task: "Contract/integration test for GET /sample in tests/AudioMam.Tests/Sample/SampleEndpointTests.cs"
Task: "Playwright e2e for the authenticated sample path in apps/web/e2e/auth-sample.spec.ts"

# Then domain models together:
Task: "Create Identity aggregate (AuthorizedUser, Session) in src/AudioMam.Domain/Identity/"
Task: "Create SampleOperationResult value object in src/AudioMam.Domain/Sample/SampleOperationResult.cs"
Task: "Define domain ports IUserRepository/ISessionStore in src/AudioMam.Domain/Identity/Ports/"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Complete Phase 1 (Setup) and Phase 2 (Foundational).
2. Complete Phase 3 (US1) — authenticated sample-operation path.
3. **STOP and VALIDATE**: run the US1 independent test; demo on staging.

### Incremental Delivery

1. Setup + Foundational → deployable empty skeleton (health checks green).
2. US1 → authenticated sample path → demo (MVP).
3. US2 → CI quality gate enforced.
4. US3 → structured logging + graceful errors.
5. Polish → quickstart validation + documentation sync.

### Parallel Team Strategy

After Foundational: Developer A → US1, Developer B → US2 (CI), Developer C → US3 (logging).
Stories integrate independently.

---

## Notes

- [P] tasks = different files, no dependencies.
- [Story] labels map tasks to spec user stories for traceability.
- Audio handling is out of scope for Sprint 0 (begins Sprint 1); the real database + migrations
  arrive at Sprint 4 (the `infrastructure/postgres/migration/` folder is created empty here).
- Honor the Definition of Done before merge: tests pass, regression green, and T043 documentation
  sync complete (constitution Principle VII).
