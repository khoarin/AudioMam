---
name: "backend-test-constitution"
description: "Apply and enforce the AudioMam back-end TESTING standards when writing, reviewing, or refactoring any back-end test code under tests/ (C# / .NET 10, xUnit, FluentAssertions 7.x, NSubstitute, Testcontainers PostgreSQL; test-first/TDD, test pyramid, Arrange-Act-Assert, test-double discipline, integration & WebApplicationFactory contract tests, architecture tests, determinism & zero-flakiness, coverage, free/OSS-only tooling). Use proactively before producing or changing back-end tests."
argument-hint: "Optional: a test file/area to apply the standard to or review"
metadata:
  author: "AudioMam"
  source: ".specify/memory/constitution-csharp-backend-test.md"
user-invocable: true
disable-model-invocation: false
---

# Back-End Testing Constitution

You are about to write, review, or refactor back-end **test** code under `tests/`. Apply the
project's back-end testing standards directly (no Spec Kit workflow required).

## Steps

1. **Read the authoritative standard**: `.specify/memory/constitution-csharp-backend-test.md`. Also
   honor its parents — `.specify/memory/constitution-csharp-backend.md` and
   `.specify/memory/constitution.md` — which take precedence on conflict (especially Principle I
   Independently Testable, VIII Test-First, and back-end §XII Testing).
2. **Apply it to the task**:
   - If **writing tests / implementing**: follow Test-First — write the failing test, see it red for
     the right reason, then the minimum code to pass, then refactor. Place tests at the lowest
     adequate layer of the pyramid; substitute only owned ports; keep tests deterministic.
   - If **reviewing**: check the change against each principle and report violations by section
     (e.g., "§IX: uses EF InMemory instead of Testcontainers"; "§XII: `Thread.Sleep` to await async"),
     each with the fix.
3. **Reconcile drift** (Principle VII): if test code and this standard diverge, fix the tests or
   propose an amendment via `/speckit-constitution` — never leave it silently inconsistent.

## Quick rules (summary — the file is authoritative)

- **§I Test-First (TDD)**: red → green → refactor; the failing test precedes the code and the order
  is visible in the PR/commits.
- **§II Pyramid**: many fast Domain/Application unit tests (no infra) → fewer Infra/API integration
  tests → few E2E; push tests down a layer when possible.
- **§III Behavior, not implementation**: assert public behavior & invariants; never private state; a
  behavior-preserving refactor breaks no test.
- **§IV Fast/isolated/deterministic/parallel**: no shared mutable state or order-coupling; inject
  `TimeProvider`; no clock/random/network/filesystem; unit tests run in milliseconds.
- **§V AAA & naming**: Arrange-Act-Assert; ubiquitous-language names
  (`Method_Scenario_Expected`); one behavior per test; no `if`/`for`/`try` logic in tests — use
  `[Theory]`/`[InlineData]`.
- **§VI Builders**: build aggregates via domain **factories** (no reflection past invariants);
  sensible defaults, override only the field under test; no magic values.
- **§VII Test doubles**: substitute only **owned ports** (NSubstitute) or hand-rolled fakes; never
  mock value objects/aggregates/third-party types; prefer **state** over interaction verification;
  verify interactions only for real side-effects (`AddAsync`, `SaveChangesAsync`, event dispatch).
- **§VIII Domain/Application units**: framework-free; cover success + invariant-violation + failure;
  assert domain events; value-object equality/validation.
- **§IX Integration**: **real PostgreSQL via Testcontainers** (NOT EF InMemory/SQLite); apply the
  real Flyway migrations; reset state between tests; share the container via a collection fixture;
  cover round-trip durability, Vietnamese Unicode, case-insensitive uniqueness/409, soft-delete, authz.
- **§X API/contract**: `WebApplicationFactory` exercises the real pipeline; override only what's
  needed; assert HTTP status + RFC 7807 ProblemDetails **`code`**; conform to `docs/api/` OpenAPI.
- **§XI Architecture tests**: enforce the onion dependency rule + conventions (NetArchTest or a
  hand-rolled reflection test); part of CI.
- **§XII Async**: `async Task` (never `async void`); await everything; flow `CancellationToken` and
  test cancellation; never block (`.Result`/`.Wait()`); **no `Thread.Sleep`** — await/poll a condition.
- **§XIII Coverage**: a signal not a target (coverlet); cover edge/failure paths; no assertion-light
  "coverage" tests.
- **§XIV Zero flaky tests**: flakiness is a defect — fix or quarantine-with-issue immediately; never
  re-run-until-green.
- **§XV First-class code**: tests meet the clean-code bar; refactor with the suite green;
  characterization tests before changing legacy/untested code.
- **§XVI Free/OSS only**: **FluentAssertions 7.x** (Apache — not commercial v8+; fallback
  AwesomeAssertions), **NSubstitute** (Moq avoided — SponsorLink), Testcontainers, coverlet,
  NetArchTest; commercial test tools prohibited unless approved.
- **§XVII CI gate & DoD**: every change runs the suite, red blocks merge; each feature ships ≥1
  automated test + 1 manual scenario; categorize tests with traits (`unit`/`integration`).

## Verify

After changes, the standard expects `dotnet test` to build clean and pass (all tests green; no
flakiness, no blocked-async, free/OSS dependencies only).
