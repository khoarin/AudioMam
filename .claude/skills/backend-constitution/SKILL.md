---
name: "backend-constitution"
description: "Apply and enforce the AudioMam back-end engineering standards when writing, reviewing, or refactoring any back-end code under src/ and tests/ (C# / .NET 10, Domain-Driven Design, layered onion architecture, aggregates, value objects, ports & adapters, persistence ignorance, CQRS-leaning use cases, async, error handling, testing, clean code, refactoring). Use proactively before producing or changing back-end code."
argument-hint: "Optional: a file/area to apply the standard to or review"
metadata:
  author: "AudioMam"
  source: ".specify/memory/constitution-csharp-backend.md"
user-invocable: true
disable-model-invocation: false
---

# Back-End Constitution

You are about to write, review, or refactor back-end code under `src/` (and its tests under
`tests/`). Apply the project's back-end engineering standards directly (no Spec Kit workflow required).

## Steps

1. **Read the authoritative standard**: `.specify/memory/constitution-csharp-backend.md`. Also honor
   the core principles in `.specify/memory/constitution.md` (they take precedence on conflict —
   especially VI Repository Architecture & API-First, VII Living Documentation, VIII Test-First).
2. **Apply it to the task**:
   - If **implementing/refactoring**: write code that satisfies every applicable principle below.
     Follow Test-First (write the failing unit test first), then implement.
   - If **reviewing**: check the change against each principle and report violations by section
     (e.g., "§II: anemic model — logic in the service, not the aggregate"), with the fix.
3. **Reconcile drift** (Principle VII): if the code and this standard diverge, fix the code or
   propose a constitution amendment via `/speckit-constitution` — never leave it silently inconsistent.

## Quick rules (summary — the file is authoritative)

- **§I Layering**: onion, dependencies inward only (Api → Application → Domain; Infrastructure →
  Application/Domain; **Domain depends on nothing**); bounded contexts; enforced by project refs +
  the architecture test.
- **§II Rich model**: behavior + invariants in the domain (no anemic models); encapsulated state;
  always-valid types (validate in constructors/factories).
- **§III Aggregates**: aggregate root = consistency boundary; one aggregate per transaction;
  reference other aggregates by id; keep aggregates small.
- **§IV Value objects**: immutable `record`/`readonly record struct`, value equality, validated;
  no primitive obsession (wrap ids).
- **§V Ubiquitous language**: names match the domain; no `Manager`/`Helper` god-classes.
- **§VI Application**: thin use cases (commands/queries); UoW boundary; DTOs at the edge — domain
  types do not cross the API boundary.
- **§VII Ports & adapters**: repositories are ports declared in Domain, implemented in
  Infrastructure; one repo per aggregate root; no `IQueryable`/ORM leaking out.
- **§VIII Persistence ignorance**: no EF/DB types in Domain; schema changes ship as migrations under
  `infrastructure/<db-type>/migration/`.
- **§IX Domain events** for significant state changes (past tense; after persistence/outbox).
- **§X Conventions**: nullable + warnings-as-errors; file-scoped namespaces; `sealed` by default;
  constructor DI; Options pattern; `record` for VO/DTO.
- **§XI Errors**: domain exceptions (`DomainException`) for invariants; `Result` for expected
  failures; ProblemDetails + stable `code` at the API edge.
- **§XII Testing**: test-first; fast framework-free Domain/Application unit tests are the primary
  net; integration tests for adapters/API (xUnit + FluentAssertions).
- **§XV Async**: async all the way; never block (`.Result`/`.Wait()`); honor `CancellationToken`
  end to end; `async Task` not `async void`; `ConfigureAwait(false)` in library layers; `Task.WhenAll`
  for independent work; `Async` suffix.
- **§XIII Refactoring + §XIV Clean Code**: behavior-preserving refactors with green tests, separate
  from behavior changes; small methods; guard clauses; ≤3 params (group into records); CQS; named
  constants; comments explain *why*.

## Verify

After changes, the standard expects `dotnet test src/AudioMam.slnx` to build clean and pass.
