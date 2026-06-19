# AudioMam Back-End Constitution (C# / .NET 10 · Domain-Driven Design)

This document is the **authoritative standard for all back-end code** under `src/` (and its tests
under `tests/`). It extends and is subordinate to the main [constitution](constitution.md): the
core principles still apply — especially **VI** (Repository Architecture & API-First), **VII**
(Living Documentation), and **VIII** (Test-First / TDD) — and the Platform constraint that the
back-end follows Domain-Driven Design. Where they overlap, the main constitution wins. Deviations
are a review blocker and MUST be justified per Governance.

**Stack**: C# on .NET 10, ASP.NET Core (Minimal APIs), DDD with an onion/clean dependency rule.
Solution layout: `AudioMam.Domain`, `AudioMam.Application`, `AudioMam.Infrastructure`,
`AudioMam.Api`, with tests in `tests/AudioMam.Tests`.

## Core Principles

### I. Layered Architecture & Dependency Rule (NON-NEGOTIABLE)

- The dependency rule points **inward only**: `Api` → `Application` → `Domain`, and
  `Infrastructure` → `Application`/`Domain`. **Domain depends on nothing.** This is enforced by
  project references, not convention.
- **Domain**: entities, value objects, aggregates, domain services, domain events, and port
  interfaces. No framework, ORM, ASP.NET, or I/O types here.
- **Application**: use cases that orchestrate the domain (commands/queries); no business rules, no
  infrastructure detail.
- **Infrastructure**: adapters implementing domain/application ports (persistence, external
  systems, messaging).
- **Api (Presentation)**: the composition root — HTTP endpoints, DI wiring, serialization,
  auth/middleware. Thin: translate HTTP ↔ application calls; no business logic.
- Each module is a **bounded context** with its own model under `AudioMam.Domain/<Context>`; a
  small **SharedKernel** holds only genuinely cross-context value objects.

### II. Rich Domain Model — No Anemic Models (NON-NEGOTIABLE)

- Business behavior and invariants live **in the domain** (entities/aggregates/domain services),
  not in application services or controllers ("anemic domain" is prohibited).
- Domain types **encapsulate** their state: no public setters that allow invalid transitions;
  expose intention-revealing methods that enforce invariants.
- A type is **always valid**: constructors/factories reject invalid input; there is no
  "half-constructed then validated later" state.

### III. Aggregates & Consistency Boundaries

- Model **aggregates** with a single **aggregate root** as the consistency boundary; external code
  references an aggregate only through its root.
- **One aggregate per transaction**: a command mutates one aggregate; changes across aggregates use
  domain events / eventual consistency, not multi-aggregate transactions.
- Reference **other aggregates by identity** (a typed id), never by holding the other aggregate's
  object graph.
- Keep aggregates **small**; size them by the invariants that must be consistent together, not by
  reporting/query convenience.

### IV. Value Objects & Strong Typing

- Model domain concepts as **value objects** — immutable, equality **by value**, validated on
  construction (use `record`/`readonly record struct`).
- Avoid **primitive obsession**: wrap ids and domain primitives in types (e.g., `FileId`,
  `CorrelationId`) instead of passing bare `Guid`/`string`.
- Value objects carry their own validation and behavior; they have no identity and no lifecycle.

### V. Ubiquitous Language

- Names in code, tests, and docs MUST match the **domain language** agreed with stakeholders; no
  technical jargon leaking into domain names, and no synonyms for the same concept.
- When the language changes, rename across the codebase (and reconcile docs per main-constitution
  Principle VII).

### VI. Application Layer — Use Cases (CQRS-leaning)

- Each use case is an explicit **command** (state change) or **query** (read) with a single
  responsibility; application services orchestrate, they do not contain business rules.
- The application layer owns the **transaction / unit-of-work** boundary and maps to/from **DTOs**
  at its edge — domain types do not cross the API boundary.
- **Mapping discipline — explicit by default, library only for complex objects.** Prefer
  **explicit, hand-written mapping** between domain types and DTOs. Use a mapping library
  (**AutoMapper**) **only for complicated/large object graphs** where it materially reduces
  boilerplate — not for small/flat DTOs (a one-line manual map is clearer and debuggable). When used,
  AutoMapper is **outbound only** (domain → DTO projection); it MUST NOT construct or rehydrate
  domain aggregates (that would require public setters/parameterless constructors and produce anemic,
  possibly-invalid models — violating §II/§IV). Pin AutoMapper to the **MIT-licensed 14.x line**
  (not the commercial v15+); mapping profiles live in the Application layer and are covered by an
  `AssertConfigurationIsValid()` test so silent gaps fail the build.
- Inputs are validated at the boundary (shape/format); domain invariants are enforced in the
  domain. Reads MAY bypass aggregates with optimized read models when justified.

### VII. Ports & Adapters (Repositories)

- Repositories and external-system gateways are **ports**: interfaces **declared in the Domain**
  (or Application), implemented in **Infrastructure**.
- **One repository per aggregate root**, returning/persisting whole aggregates; no generic
  `IRepository<T>` over arbitrary entities, and no exposing `IQueryable`/ORM types out of
  Infrastructure (no leaky abstractions).
- The domain never sees the persistence technology; swapping the store changes only Infrastructure.

### VIII. Persistence Ignorance & Migrations

- The Domain has **no persistence concerns** — no EF attributes, base classes, or DB types on
  domain models; mapping lives in Infrastructure (e.g., EF Core fluent configuration, or — as used
  by the Catalog context — Dapper SQL with row mappers).
- All schema changes ship as **migration scripts** under `infrastructure/<db-type>/migration/`
  (main constitution Principle VI); no out-of-band/manual schema edits.
- Repositories return fully-rehydrated aggregates; persistence concerns (concurrency tokens,
  mapping) stay in Infrastructure.
- **Micro-ORM (Dapper) read mapping.** When an adapter maps rows by hand, materialize them into a
  **private, mutable row POCO** (settable properties matched to columns by name) and project that to
  the aggregate via its `Reconstitute`/factory — **never** bind the reader directly to a positional
  `record`, to the domain type, or to a DTO. A positional `record` fails to materialize nullable or
  temporal columns (the constructor signature must match every column's CLR type exactly), and
  binding the domain type would force public setters/parameterless constructors, producing anemic,
  possibly-invalid models (violating §II/§IV). **Resolve provider type quirks in the adapter**, not
  the Domain — e.g., PostgreSQL `timestamptz` materializes as `DateTime` (UTC), so convert it to the
  domain's `DateTimeOffset` inside the row mapper. (Codifies a defect fixed in the Sprint 3 Catalog
  `FolderRepository`.)

### IX. Domain Events

- Significant state changes raise **domain events**; cross-aggregate side effects and integrations
  react to events rather than being inlined into the command.
- Events are immutable, named in past tense (`FileImported`), and dispatched after the aggregate is
  persisted (or via an outbox for reliability across process boundaries).

### X. C# / .NET Conventions

- `Nullable` and `ImplicitUsings` enabled; treat warnings as errors in CI. Latest C# language
  version; **file-scoped namespaces**; `sealed` by default for classes not designed for inheritance.
- **Async all the way**: public I/O methods are `async`, return `Task`/`ValueTask`, accept and honor
  a `CancellationToken`; never `.Result`/`.Wait()` (no sync-over-async).
- Dependency injection via **constructor injection** only; no service locator and no static mutable
  state. Use the **Options pattern** for configuration (no scattered `IConfiguration` reads in the
  domain/application).
- Prefer `record` for value objects and DTOs; immutable by default; expressions over mutation where
  it aids clarity.

### XI. Error Handling

- Use exceptions for **truly exceptional** conditions; model **expected** domain failures explicitly
  (a `Result`/typed outcome) instead of throwing for control flow.
- Throw specific **domain exceptions** for violated invariants — never bare `Exception`.
- Map failures to RFC 7807 **ProblemDetails** with a stable, locale-independent `code` at the API
  edge (the client localizes), consistent with the front-end contract.

### XII. Testing (test-first)

- Develop **test-first** (main constitution Principle VIII): write the failing test, see it red,
  then implement.
- **Unit-test the Domain and Application layers with no infrastructure** — these are framework-free
  and fast; they are the primary safety net.
- **Integration-test adapters and the API** (e.g., `WebApplicationFactory`, a real/containerized DB
  where it matters). Use xUnit + FluentAssertions.
- Test **behavior and invariants**, not private implementation; cover success, invariant-violation,
  and failure paths.
- The full, authoritative back-end **testing** standard (test pyramid, naming/AAA, test-double
  discipline, Testcontainers integration tests, WebApplicationFactory/contract tests, architecture
  tests, flakiness, coverage, and free/OSS tooling) lives in
  [constitution-csharp-backend-test.md](constitution-csharp-backend-test.md). It is binding for test
  code under `tests/` and is kept in sync per Principle VII.

### XIII. Refactoring Discipline

- **Behavior-preserving + green tests.** Refactor only with the suite green; fast framework-free
  Domain/Application unit tests are the safety net that makes refactoring safe (the "refactor" in
  the main constitution's red-green-refactor). A refactor changes structure, never behavior.
- **Separate refactor from behavior change.** Keep refactors in their own commits/PRs, distinct from
  feature or bug-fix changes.
- **Small, automated steps.** Use IDE refactorings (rename per the ubiquitous language, extract
  method/class/value object); avoid big-bang rewrites without explicit justification.
- **Refactor toward the DDD standard** — e.g., push logic out of application services and persistence
  into the domain (eliminate anemic models); replace primitives with value objects; split an
  oversized aggregate; extract a bounded context when one model serves two languages; remove leaky
  abstractions (no `IQueryable`/ORM types escaping Infrastructure) and dead code.
- **Protect the boundaries.** The onion dependency rule MUST remain intact across refactors — guard
  it with an architecture/dependency test. Public API and OpenAPI contracts stay stable or are
  explicitly versioned; no silent breaking changes (update `docs/api/` per main-constitution VII).
- **Legacy/untested code:** add **characterization tests** that pin current behavior before
  refactoring it. Abstract on the third duplication (rule of three), not the first; leave touched
  code cleaner (boy-scout rule) without unrelated rewrites.

### XIV. Clean Code

- **Intention-revealing names** drawn from the ubiquitous language (§V); no cryptic abbreviations.
  Avoid generic `Manager`/`Helper`/`Util` god-classes — name types for their responsibility.
- **Small methods that do one thing** at a single level of abstraction; if a method needs a comment
  to explain a block, extract a well-named method. Keep types focused (single responsibility).
- **Guard clauses over deep nesting.** Validate/return early; keep cyclomatic complexity low.
- **Few parameters.** Prefer ≤3; group related parameters into a record/value object (counters
  primitive obsession, §IV). Avoid boolean flag parameters — split the method or use an enum/options.
- **Command-Query Separation.** A method either changes state or returns a value, not both
  surprisingly; queries are side-effect-free.
- **No magic values.** Name numbers/strings as constants or enums.
- **Comments explain _why_, not _what_.** Prefer self-documenting code; delete commented-out and dead
  code (warnings-as-errors enforces unused). Do not hide large classes behind `#region` — split them.
- **Immutability and expressions by default** (records, expression-bodied trivial members); DRY with
  judgment (rule of three, §XIII); high cohesion, low coupling. Formatting is automated
  (`.editorconfig` + `dotnet format`).

### XV. Asynchronous Programming (expands §X)

- **Async all the way.** I/O-bound operations are `async` end to end. **Never block on async** —
  no `.Result`, `.Wait()`, `.GetAwaiter().GetResult()`, or `Thread.Sleep` (use `await Task.Delay`).
  Sync-over-async deadlocks and starves the thread pool.
- **Honor `CancellationToken`.** Every async I/O method accepts a `CancellationToken` and passes it
  down; endpoints flow the request's `HttpContext.RequestAborted`/endpoint `CancellationToken` into
  the application and infrastructure so work is cancelled when the caller goes away.
- **`async Task`, not `async void`** — except for genuine event handlers. `async void` cannot be
  awaited and its exceptions crash the process.
- **`ConfigureAwait(false)` in library layers** (Domain/Application/Infrastructure class libraries)
  to avoid capturing a context; it is unnecessary in the ASP.NET Core request path (no sync context)
  but harmless.
- **Don't await sequentially when independent.** Start independent operations and `await
  Task.WhenAll(...)`; await in a loop only for genuinely dependent steps.
- **Name async methods with the `Async` suffix**; return `Task`/`ValueTask` (`ValueTask` only on
  measured hot paths). Stream sequences with `IAsyncEnumerable<T>` + `[EnumeratorCancellation]`.
- **Surface, don't swallow.** Let exceptions propagate to the boundary handler (§XI); never
  `catch { }` an awaited call to hide failures.

## Governance

- This back-end constitution is **authoritative for `src/`/back-end `tests/`** and is subordinate to
  the main AudioMam [constitution](constitution.md); conflicts resolve in favor of the main
  constitution's core principles, then this document.
- **Compliance**: back-end plans, PRs, and reviews MUST verify adherence; a change violating a
  NON-NEGOTIABLE principle MUST NOT be merged. The DDD dependency rule SHOULD be enforced
  mechanically (project references and/or an architecture test).
- **Amendments** follow the same procedure and semantic-versioning policy as the main constitution
  (MAJOR: incompatible removal/redefinition; MINOR: new principle/section or materially expanded
  guidance; PATCH: clarifications). Record amendments here and reconcile drift per main-constitution
  Principle VII.
- **Runtime guidance**: `docs/architecture/` and the current feature plan provide day-to-day detail;
  neither may contradict this document.

## Appendix — Reference Patterns (Examples)

Illustrative snippets; adapt names per bounded context.

### Value object & aggregate root (rich, always-valid) — §II, §III, §IV

```csharp
namespace AudioMam.Domain.Files;

public readonly record struct FileId(Guid Value)
{
    public static FileId New() => new(Guid.NewGuid());
}

public sealed class AudioFile // aggregate root
{
    private AudioFile(FileId id, string title, FileStatus status)
    {
        Id = id;
        Title = title;
        Status = status;
    }

    public FileId Id { get; }
    public string Title { get; private set; }
    public FileStatus Status { get; private set; }

    public static AudioFile Import(FileId id, string title)
    {
        if (string.IsNullOrWhiteSpace(title))
            throw new DomainException("Title is required.");
        return new AudioFile(id, title.Trim(), FileStatus.Draft);
    }

    public void Rename(string newTitle) // behavior + invariant lives in the domain
    {
        if (string.IsNullOrWhiteSpace(newTitle))
            throw new DomainException("Title is required.");
        Title = newTitle.Trim();
    }
}
```

### Port in Domain, adapter in Infrastructure — §VII, §VIII

```csharp
// AudioMam.Domain/Files/Ports/IAudioFileRepository.cs
namespace AudioMam.Domain.Files.Ports;

public interface IAudioFileRepository
{
    Task<AudioFile?> GetAsync(FileId id, CancellationToken ct);
    Task AddAsync(AudioFile file, CancellationToken ct);
}

// AudioMam.Infrastructure/Files/AudioFileRepository.cs — implements the port; EF lives here only.
```

### Application use case — thin orchestration, DTO boundary — §VI

```csharp
namespace AudioMam.Application.Files;

public sealed record RenameFileCommand(Guid FileId, string NewTitle);

public sealed class RenameFileHandler(IAudioFileRepository repo, IUnitOfWork uow)
{
    public async Task ExecuteAsync(RenameFileCommand cmd, CancellationToken ct)
    {
        var file = await repo.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new NotFoundException(nameof(AudioFile), cmd.FileId);
        file.Rename(cmd.NewTitle);   // business rule enforced in the domain
        await uow.SaveChangesAsync(ct);
    }
}
```

### Clean code & refactoring (before → after) — §XIII, §XIV

```csharp
// ❌ Before: vague names, boolean flag param, deep nesting, magic numbers, primitive money,
//    command + query mixed (CQS violation).
public decimal Process(Order o, bool apply)
{
    if (o != null)
    {
        if (o.Items.Count > 0)
        {
            decimal t = 0;
            foreach (var i in o.Items) t += i.Price * i.Qty;
            if (t > 100) t = t * 0.9m;
            if (apply) o.Total = t;
            return t;
        }
    }
    return 0;
}
```

```csharp
// ✅ After: named constants, guard clauses, intention-revealing names, Money value object
//    (no primitive obsession), pure query (CQS) — applying the total is a separate command on
//    the aggregate. Line total lives on the item (rich model).
private const decimal BulkThreshold = 100m;
private const decimal BulkDiscountRate = 0.10m;

public Money CalculateTotal(Order order)
{
    ArgumentNullException.ThrowIfNull(order);
    if (order.Items.Count == 0)
        return Money.Zero;

    var subtotal = order.Items.Aggregate(Money.Zero, (sum, item) => sum + item.LineTotal);
    return subtotal > BulkThreshold ? subtotal.ApplyDiscount(BulkDiscountRate) : subtotal;
}
```

**Version**: 1.6.0 | **Ratified**: 2026-06-18 | **Last Amended**: 2026-06-19

<!--
Amendment 1.6.0 (2026-06-19, MINOR — expanded guidance): §VIII gains a "Micro-ORM (Dapper) read
mapping" rule — map rows through a private mutable row POCO and project to the aggregate via its
Reconstitute/factory (never bind a positional record/the domain type/a DTO directly to the reader),
and resolve provider type quirks (e.g. PostgreSQL timestamptz → DateTimeOffset) in the adapter. Also
notes the Catalog context uses Dapper. Codifies a defect fixed in the Sprint 3 FolderRepository (a
positional record failed to materialize the nullable parent_id / timestamptz columns). No principle
removed/redefined.

Amendment 1.5.0 (2026-06-18, MINOR — new companion standard): §XII (Testing) now points to the new
authoritative back-end testing constitution (constitution-csharp-backend-test.md), which is binding
for test code under tests/. No principle removed/redefined.

Amendment 1.4.0 (2026-06-18, MINOR — new guidance): §VI gains a "Mapping discipline" rule —
explicit hand-written mapping by default; AutoMapper only for complicated object graphs, outbound
(domain→DTO) only, never to construct/rehydrate aggregates; pinned to the MIT-licensed 14.x line
(not commercial v15+). Rationale: keep the rich, always-valid domain (§II/§IV) and avoid hidden,
hard-to-debug mappings and a paid dependency for trivial cases. No principle removed/redefined.
-->
