# Phase 1 Data Model: Project Framework & Infrastructure (Sprint 0)

Sprint 0 uses **in-memory/stub** persistence (no database). These entities define the working
shapes the skeleton manipulates; from Sprint 4 they are revisited and persisted via the real
database and migrations. Field types are conceptual (language-agnostic).

**DDD framing**: Sprint 0 introduces two bounded contexts — **Identity** (AuthorizedUser, Session)
and **Sample** (SampleOperationResult) — plus a small **SharedKernel** (CorrelationId value object).
`AuthorizedUser` is the Identity aggregate root; `Session` is an entity within it.
`SampleOperationResult` is a value object. `LogEntry` is an observability artifact, not a domain
entity. Repository/port interfaces are owned by the Domain layer; their stub implementations live in
Infrastructure (see [plan.md](plan.md) Project Structure).

## Entity: AuthorizedUser (Identity context — aggregate root)

The single account permitted to sign in during Sprint 0.

| Field | Type | Notes |
| --- | --- | --- |
| username | string | The hardcoded login name; non-empty. |
| passwordHash | string | Hash of the hardcoded password; never stored or logged in plaintext. |

> UI language preference is a front-end concern (localization is front-end-only); the back-end does
> not store a locale.

- **Identity/uniqueness**: exactly one user exists in Sprint 0; `username` is the identifier.
- **Validation**: credentials must match the configured hardcoded values; empty/malformed input is
  rejected (Edge Case).
- **Out of scope (Sprint 0)**: multi-user management, roles/permissions, registration, SSO identity.

## Entity: Session (Identity context — entity)

An authenticated context established after successful sign-in.

| Field | Type | Notes |
| --- | --- | --- |
| sessionId | string (opaque) | Issued on sign-in; carried via HTTP-only cookie. |
| username | string | The authenticated user (references AuthorizedUser). |
| createdAt | timestamp (UTC) | Issue time. |
| state | enum(`active`,`ended`) | `ended` after sign-out or expiry. |

- **Lifecycle**: `active` on sign-in → `ended` on sign-out (and on expiry).
- **Validation**: protected operations require an `active` session; otherwise the request is
  rejected (FR-003, User Story 1 scenario 3).

## Entity: SampleOperationResult (Sample context — value object)

The valid output returned by the trivial non-audio sample operation — the Sprint 0 acceptance
signal (FR-004).

| Field | Type | Notes |
| --- | --- | --- |
| value | string | Fixed/echoed value proving end-to-end plumbing (non-audio). |
| generatedAt | timestamp (UTC) | When the result was produced. |
| correlationId | string | Correlates the result with its log entries. |

- **Validation**: present and non-empty for a successful operation; storage-unavailable conditions
  return a graceful error and are logged (Edge Case).

## Entity: LogEntry (observability artifact — not a domain entity)

A recorded event or error (structured logging; FR-006).

| Field | Type | Notes |
| --- | --- | --- |
| timestamp | timestamp (UTC) | Required. |
| level | enum(`info`,`warning`,`error`) | Severity. |
| message | string | Human-readable summary (localization-independent / English for ops). |
| context | object | Structured properties (operation, user, etc.). |
| correlationId | string | Ties related log entries together across a request. |

- **Note**: log entries are an observability artifact (sink-dependent), not application data
  persisted via the repository abstraction.

## Supporting configuration shapes (not persisted entities)

- **FeatureFlag**: `{ name: string, enabled: boolean }` — configuration-driven; read by back-end and
  surfaced to the web client to hide unfinished work (FR-008).
- **HealthStatus**: `{ status: enum(healthy, unhealthy), readiness: enum(ready, not-ready),
  checks: [{ name, status }] }` — returned by the health/readiness endpoint (FR-014); `not-ready`
  when a required dependency is unavailable (Edge Case).

## Relationships

- `AuthorizedUser (1) ── (0..*) Session` — a user may hold sessions over time (one active at a time
  in Sprint 0).
- `Session (1) ── (0..*) SampleOperationResult` — results are produced within an authenticated
  session.
- `correlationId` links a `SampleOperationResult` (or a failed request) to its `LogEntry` records.

## Forward note (Sprint 4)

These shapes are intentionally minimal. The real domain (files, folders, metadata, categories,
status lifecycle, users/groups) and its PostgreSQL schema + migrations arrive at Sprint 4; the
Sprint 0 repository abstraction is the seam where that swap happens.
