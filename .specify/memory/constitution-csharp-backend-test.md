# AudioMam Back-End Testing Constitution (C# / .NET 10 · xUnit)

This document is the **authoritative standard for all back-end test code** under `tests/` (and any
test helpers). It is subordinate to the main [constitution](constitution.md) and the
[back-end constitution](constitution-csharp-backend.md); where they overlap, the main constitution
wins, then the back-end constitution, then this document. It operationalizes main-constitution
**Principle I** (Independently Testable Increments) and **Principle VIII** (Test-First / TDD), and
back-end **§XII** (Testing) and **§XIII** (Refactoring). Deviations are a review blocker and MUST be
justified per Governance.

**Stack (all free / OSS — see §XVI)**: xUnit, **FluentAssertions 7.x** (Apache-2.0; *not* the
commercial v8+), **NSubstitute** (BSD), **Testcontainers for .NET** (PostgreSQL), `coverlet` for
coverage, and a hand-rolled reflection test or **NetArchTest** (MIT) for architecture rules.
`WebApplicationFactory` (`Microsoft.AspNetCore.Mvc.Testing`) hosts the API for integration tests.

## Core Principles

### I. Test-First / TDD (NON-NEGOTIABLE)

- Strict **red → green → refactor**: write the test, run it, see it fail for the right reason, then
  write the minimum code to pass, then refactor with the suite green.
- A test MUST precede the implementation it covers; reviewers MUST be able to see this (commit
  order / PR structure). Tasks order test tasks before their implementation tasks within a story.
- Tests are NOT optional and are NOT written "after to hit coverage". A behavior without a test that
  was seen to fail first does not satisfy this principle.

**Rationale**: Test-first turns each requirement into an executable spec, forces testable designs,
and guarantees every behavior has a regression guard — the engine of the whole DoD.

### II. The Test Pyramid & Layered Strategy

- **Many** fast **unit tests** at the Domain and Application layers (no infrastructure). **Fewer**
  **integration tests** at boundaries (repositories/API against a real containerized DB). **Few**
  end-to-end tests for the critical user journey.
- Per layer:
  - **Domain** — pure unit tests of aggregates, value objects, domain services, domain events; no
    mocks needed for pure logic.
  - **Application** — use-case (command/query) tests with **ports substituted** (NSubstitute) or
    in-memory fakes; assert orchestration + transaction/UoW usage, not business rules (those are
    domain tests).
  - **Infrastructure** — integration tests of Dapper repositories/SQL against **real PostgreSQL**
    (Testcontainers); §IX.
  - **Presentation/API** — `WebApplicationFactory` tests of the real pipeline; §X.
- Push tests **down** the pyramid: prefer a domain unit test over an integration test when the
  behavior can be expressed without infrastructure.

**Rationale**: Fast framework-free tests are the primary safety net; a thin layer of real-DB and
API tests proves the wiring without making the suite slow or flaky.

### III. Test Behavior, Not Implementation (NON-NEGOTIABLE)

- Assert **observable behavior, public API, and invariants** — never private fields/methods or
  internal structure. A behavior-preserving refactor MUST NOT break a single test.
- Do not reach into internals via reflection (except characterization of legacy code, §XV) or
  `InternalsVisibleTo` to assert private state.
- Cover, for each behavior: the **success** path, the **invariant-violation** path (factory/guard
  rejects bad input), and the **failure** path (not-found, conflict, denied).

**Rationale**: Tests coupled to implementation rot on every refactor and discourage cleanup;
behavior tests are the contract that makes refactoring (§XIII) safe.

### IV. Fast, Isolated, Deterministic, Parallelizable (NON-NEGOTIABLE)

- **Isolated**: no shared mutable state between tests; no dependence on execution order; each test
  arranges and disposes its own state.
- **Deterministic**: no wall-clock, randomness, network, or ambient filesystem. Inject
  **`TimeProvider`** (use a fake/`FakeTimeProvider`) for time and seed any randomness; pass
  identifiers in rather than generating them ambiently.
- **Parallel-safe**: unit tests run in parallel by default; integration tests that share a resource
  use an xUnit **collection** to coordinate, never `Thread.Sleep` or global statics.
- Unit tests complete in **milliseconds**; a slow unit test is a design smell (hidden I/O).

**Rationale**: Speed and determinism are what make a test suite trusted and run constantly;
flakiness or order-coupling destroys that trust faster than missing coverage.

### V. Structure & Naming (Arrange–Act–Assert)

- Every test follows **Arrange → Act → Assert** (or Given–When–Then), visually separated.
- **One behavior per test**; multiple assertions are fine if they describe one outcome (use a
  FluentAssertions `AssertionScope` to report all failures together).
- Names are intention-revealing and drawn from the **ubiquitous language** — e.g.
  `Create_WithDuplicateNameInParent_IsRejected`, `DeleteFolder_SoftDeletesDescendants`.
- **No logic in tests**: no `if`/`for`/`while`/`try` controlling assertions, no production code paths
  re-implemented in the test. Data-vary with `[Theory]`/`[InlineData]`/`[MemberData]`, not loops.

**Rationale**: A test is also documentation; AAA + a behavioral name lets a reader understand the
requirement and the failure at a glance.

### VI. Test Data Builders

- Construct aggregates through **builders / object mothers** that call the domain's **factory
  methods** (respecting "always-valid", no public setters; back-end §II/§IV) — never via reflection
  to bypass invariants.
- Provide sensible defaults; let each test override only the field under test. **No magic values** —
  name meaningful constants.
- Keep fixtures minimal and relevant; avoid sprawling shared setup that hides what a test depends on.

**Rationale**: Builders keep tests readable and resilient to constructor changes, and force tests to
go through the same valid-construction path as production.

### VII. Test-Double Discipline

- **Substitute only ports you own** (Domain/Application interfaces) with NSubstitute, or use a
  hand-rolled **in-memory fake** when a reusable real implementation reads better (e.g. an in-memory
  `IFolderRepository`). Prefer fakes for repositories; reserve substitutes for interaction checks.
- **Never** mock value objects, entities/aggregates, or third-party/framework types you don't own —
  wrap those behind a port and fake the port.
- Prefer **state verification** over interaction verification. Verify interactions **only** for
  genuine command side-effects that have no observable state (e.g. `repo.AddAsync`, `uow.SaveChangesAsync`,
  domain-event dispatch). Avoid over-specified mocks (strict argument matchers on everything) — they
  are brittle and test the mock, not the behavior.

**Rationale**: Mocks that mirror implementation make tests fragile; faking owned roles and asserting
state keeps tests aligned with behavior and stable across refactors.

### VIII. Domain & Application Unit Tests

- Run with **no infrastructure** and no I/O — the fast core of the pyramid.
- **Domain**: value-object validation & equality-by-value; aggregate invariants and factory
  rejections; domain-service decisions (e.g., the access-policy allow/deny matrix); **domain events
  raised** on state changes.
- **Application**: each command/query handler — happy path, validation/precondition failures
  (not-found → typed failure), and that it uses the UoW/transaction boundary correctly, with ports
  substituted/faked.

**Rationale**: These tests are cheap, exhaustive, and where most behavior should be pinned, per the
DDD layering that keeps Domain/Application framework-free.

### IX. Integration Tests with Real PostgreSQL (Testcontainers) (NON-NEGOTIABLE for adapters)

- Test Dapper repositories and SQL against a **real PostgreSQL** spun up by **Testcontainers** — NOT
  an in-memory/SQLite substitute (they do not honor PostgreSQL collation, partial/unique indexes, or
  Unicode normalization, which are exactly the behaviors under test).
- **Apply the real migrations** (the Flyway SQL scripts under `infrastructure/postgres/migration/`)
  to the container so tests run the production schema, not an ad-hoc one.
- **Reset state between tests** (truncate/respawn or a per-test transaction rollback) so tests stay
  isolated. Share the container via an xUnit **collection fixture** for speed; do not share data.
- Explicitly cover: create→read-back round trip and **durability**, **Vietnamese Unicode** round-trip,
  **case-insensitive/normalized uniqueness** (and the concurrency → 409 path), **soft-delete**
  visibility and name-reuse, and authorization denials.

**Rationale**: The risky, easy-to-get-wrong behavior lives in SQL and the schema; only a real
database makes these tests representative.

### X. API / Contract Tests (`WebApplicationFactory`)

- Exercise the **real request pipeline** (routing, authentication, middleware, model binding,
  serialization) via `WebApplicationFactory`; override **only** what a test needs (test DB connection
  string, a fake authenticator, feature-flag state).
- Assert on **HTTP status codes and RFC 7807 ProblemDetails** with the **stable, locale-independent
  `code`** (back-end §XI) — the API does not localize.
- Tests MUST conform to the **OpenAPI contract** in `docs/api/` (the source of truth, Principle VI);
  a response shape diverging from the contract is a failure.
- Gate protected endpoints behind their **feature flag** and assert both enabled and disabled
  behavior where relevant.

**Rationale**: Contract/API tests prove the seams the front-end, mobile, and other streams depend on,
and keep the implementation honest against the published contract.

### XI. Architecture / Boundary Tests

- An automated test MUST enforce the **onion dependency rule** (Domain depends on nothing;
  `Application → Domain`; `Infrastructure/Api` inward only) and key conventions (no ORM/ADO.NET or
  `IQueryable` types escaping Infrastructure; async-suffix; sealed-by-default where required).
- Implement with a hand-rolled reflection test or **NetArchTest** (MIT, free). The rule is part of
  CI and fails the build on violation.

**Rationale**: The dependency rule is only real if it is mechanically enforced; an architecture test
prevents slow erosion of the layering across many PRs.

### XII. Async Test Discipline

- Async tests are **`async Task`** (never `async void`), **await** all awaitables, and **flow a
  `CancellationToken`**; add a test for the **cancellation** path on cancellable operations.
- **Never block** on async in tests (`.Result`, `.Wait()`, `.GetAwaiter().GetResult()`).
- **No `Thread.Sleep`** to "wait" for async work — await the operation or poll a condition with a
  bounded timeout; time-based sleeps are the #1 source of flakiness.

**Rationale**: Mirrors back-end §XV in the tests, and eliminates the sleep-based flakiness that
erodes suite trust.

### XIII. Coverage Is a Signal, Not a Target

- Measure with **coverlet** in CI. Aim for **meaningful** coverage of the Domain and Application
  layers and of edge/failure paths — not a vanity percentage.
- Do not write assertion-light tests to move a number, and do not exclude code to flatter coverage.
  Uncovered Domain/Application branches are a review discussion; trivial wiring may be left to
  integration tests.

**Rationale**: Coverage finds untested code; it does not prove correctness. Chasing 100% produces
brittle, low-value tests and a false sense of safety.

### XIV. Zero Flaky Tests (NON-NEGOTIABLE)

- A flaky test is a **defect**, not a nuisance. The suite MUST be reliably green; a test that fails
  intermittently is fixed or **quarantined with a tracking issue immediately** — never re-run until
  green and ignored.
- Determinism rules of §IV/§XII are the prevention; shared external state, timing, and ordering are
  the usual causes.

**Rationale**: One tolerated flaky test trains the team to ignore red, which defeats the entire gate.

### XV. Tests Are First-Class Code

- Test code meets the same clean-code bar as production (back-end §XIV): intention-revealing names,
  small focused tests, DRY with judgment (shared builders/fixtures), no dead or commented-out tests.
- **Refactor tests** alongside production code (with the suite green). Before changing **legacy /
  untested** code, add **characterization tests** that pin current behavior, then refactor
  (boy-scout rule).

**Rationale**: Unmaintained tests rot and get deleted or ignored; treating them as first-class keeps
the safety net trustworthy.

### XVI. Free / OSS Test Tooling Only (NON-NEGOTIABLE)

- All test dependencies MUST be free / open-source. Specifically: **FluentAssertions pinned to 7.x**
  (Apache-2.0 — the commercial v8+ MUST NOT be used; the drop-in fork **AwesomeAssertions** is the
  fallback), **NSubstitute** (free), **Testcontainers**, **coverlet**, **NetArchTest**.
- **Moq is avoided** (the SponsorLink incident). **Commercial mocking/isolation tools**
  (Telerik JustMock, Typemock) are prohibited unless explicitly approved per Governance.
- CI SHOULD pin exact versions (and ideally a license guard) so a transitive bump cannot pull a
  commercially-relicensed package.

**Rationale**: Consistent with the project-wide decision to avoid commercially-relicensed libraries;
keeps the build legally clean and reproducible.

### XVII. CI Gate & Definition of Done

- Every change runs the full suite; **red blocks merge** to main (Principle I/III).
- Each feature ships **≥1 automated test AND ≥1 documented manual test scenario**
  (`sample input → expected result`), per main-constitution Principle I.
- Tests are categorized (e.g. xUnit **traits**: `unit` / `integration`) so fast unit tests can run on
  every change and slower integration tests run in the gate.

**Rationale**: The gate is what makes "independently testable, zero-regression increments" real
rather than aspirational.

## Governance

- Authoritative for back-end **test code under `tests/`**; subordinate to the main
  [constitution](constitution.md) and [back-end constitution](constitution-csharp-backend.md).
- **Compliance**: test plans, PRs, and reviews MUST verify adherence; a change violating a
  NON-NEGOTIABLE principle MUST NOT be merged.
- **Amendments** follow the same procedure and semantic-versioning policy as the main constitution
  (MAJOR: incompatible removal/redefinition; MINOR: new principle/section or materially expanded
  guidance; PATCH: clarifications). Record amendments here and reconcile drift per main-constitution
  Principle VII.
- **Runtime guidance**: `docs/architecture/` and the current feature plan provide day-to-day detail;
  neither may contradict this document.

## Appendix — Reference Patterns (Examples)

Illustrative; adapt names per bounded context. Free tooling only.

### Application use-case test — AAA, NSubstitute, FluentAssertions

```csharp
public sealed class CreateFolderHandlerTests
{
    [Fact]
    public async Task Create_WithDuplicateNameInParent_IsRejected()
    {
        // Arrange
        var repo = Substitute.For<IFolderRepository>();
        repo.ExistsWithNameAsync(parentId, "Newsroom", Arg.Any<CancellationToken>())
            .Returns(true);
        var uow = Substitute.For<IUnitOfWork>();
        var sut = new CreateFolderHandler(repo, uow);

        // Act
        var act = () => sut.ExecuteAsync(new CreateFolderCommand(parentId, "newsroom"), CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<DuplicateFolderNameException>();
        await uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}
```

### Domain unit test — invariants & value objects (no mocks)

```csharp
[Theory]
[InlineData("")]
[InlineData("   ")]
public void FolderName_RejectsEmptyOrWhitespace(string raw)
    => FluentActions.Invoking(() => FolderName.Create(raw))
        .Should().Throw<DomainException>();
```

### Integration test — real PostgreSQL via a shared collection fixture (Testcontainers)

```csharp
[CollectionDefinition("postgres")]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture>;

public sealed class PostgresFixture : IAsyncLifetime
{
    public PostgreSqlContainer Container { get; } =
        new PostgreSqlBuilder().WithImage("postgres:16").Build();

    public async Task InitializeAsync()
    {
        await Container.StartAsync();
        await MigrationRunner.ApplyFlywayScriptsAsync(Container.GetConnectionString()); // real schema
    }
    public Task DisposeAsync() => Container.DisposeAsync().AsTask();
    // Each test truncates/respawns its own data before running (isolation).
}
```

### API/contract test — WebApplicationFactory, ProblemDetails code

```csharp
[Fact]
public async Task POST_folder_unauthenticated_returns_401_with_stable_code()
{
    using var client = _factory.CreateClient();           // real pipeline; auth NOT faked here
    var res = await client.PostAsJsonAsync("/api/folders", new { name = "X" });

    res.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    var problem = await res.Content.ReadFromJsonAsync<ProblemDto>();
    problem!.Code.Should().Be("auth.required");           // stable, locale-independent
}
```

**Version**: 1.0.0 | **Ratified**: 2026-06-18 | **Last Amended**: 2026-06-18
