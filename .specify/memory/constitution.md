<!--
SYNC IMPACT REPORT
==================
Version change: 1.6.2 → 1.7.0
Rationale: MINOR — Principle IV (Non-Destructive Editing by Default) gains explicit
capability-based PHASING for two of its clauses: undo/redo binds from Sprint 16 and
auto-save/crash-recovery from Sprint 24 (the sprints that ship those capabilities), and neither
applies to earlier editor sprints that deliver only the framework/model (e.g. Sprint 15 / feature
023). The core mandate — non-destructive EDL/segment model, media recoverable, edit state
saveable/reopenable/continuable — is now stated as UNCONDITIONAL and unchanged. Materially
expanded normative guidance, not a removal/redefinition. Prompted by the /speckit-analyze finding
C1 on feature 023. (Prior: v1.6.2 PATCH added the DDD back-end-standard pointer; v1.6.1 relocated
the front-end standards to constitution-frontend.md.)

Principles:
  I.    Independently Testable Increments (NON-NEGOTIABLE)   — unchanged
  II.   Verified Against Standard Sample Media               — unchanged
  III.  Feature Flags & Zero Regression                      — unchanged
  IV.   Non-Destructive Editing by Default                   — AMENDED (capability-based phasing)
  V.    Performance Budgets as Acceptance Gates              — unchanged
  VI.   Repository Architecture & API-First Contracts        — unchanged
  VII.  Living Documentation & Constitution Upkeep           — unchanged
  VIII. Test-First Development (NON-NEGOTIABLE)               — unchanged

Sections:
  - Platform & Technology Constraints                 — DDD bullet now points to constitution-csharp-backend.md
  - Front-End Engineering Standards (React + Tailwind) — pointer to constitution-frontend.md
  - Development Workflow & Quality Gates              — unchanged
  - Governance                                        — unchanged

Companion constitutions:
  - .specify/memory/constitution-frontend.md       (front-end: React + Tailwind v4 + TanStack Query + Zustand)
  - .specify/memory/constitution-csharp-backend.md (back-end: C# / .NET 10 + DDD)

Templates requiring updates:
  ✅ .specify/templates/plan-template.md   — Constitution Check is generic; remains compatible.
  ✅ .specify/templates/spec-template.md    — no token changes.
  ✅ .specify/templates/tasks-template.md   — no token changes.
  ✅ .specify/templates/checklist-template.md — generic; compatible.
  (No .specify/templates/commands/ directory present.)

Propagated to feature artifacts:
  ⚠ apps/web (feature 001) currently uses plain Vite CSS, NOT Tailwind v4 — this is drift from
    the new section. Adopt Tailwind CSS v4 (@tailwindcss/vite + CSS-first @theme) and migrate the
    sign-in/sample views; recommended follow-up, not mandated retroactively on Sprint 0.
  ⚠ specs/001-project-infrastructure/research.md §3 / plan.md should record Tailwind v4 as the
    styling choice when the front-end is next touched (Principle VII).

Migration note (v1.7.0):
  - MANDATORY for planned work: the Sprint 16 spec MUST carry explicit acceptance criteria proving
    the undo/redo clause of Principle IV is satisfied, and the Sprint 24 spec MUST do the same for
    auto-save/crash-recovery. Sprint 15 (feature 023) is confirmed compliant under the phased
    reading (framework/model only; no destructive ops, no undo, no auto-save).

Deferred / follow-up TODOs:
  - Acceptance thresholds referenced by Principle V remain open in plan.md (latency S2,
    noise-reduction A2, Vietnamese STT A4); project work items, not constitution placeholders.
  - Top-level folders (docs/, src/, apps/, infrastructure/, tests/) do not yet exist on disk;
    they MUST be created as work begins so the repo matches Principle VI.
-->

# AudioMam Constitution

AudioMam is a multi-platform audio editing system (full-featured Web client, lightweight
Mobile client, and a parallel AI service) covering the Editing module (requirement items
12–19). This constitution defines the non-negotiable engineering principles that govern how
every sprint, feature, and release is built and accepted.

## Core Principles

### I. Independently Testable Increments (NON-NEGOTIABLE)

Every feature MUST be demoable and independently testable on its own, end-to-end
(UI → service → storage), within the sprint that delivers it.

- Each feature MUST ship with at least one automated test AND one documented manual test
  scenario expressed as `sample input → expected result`.
- A feature is NOT done until it runs end-to-end on staging, is reviewed, passes automated
  tests, and is merged to the main branch.
- "Works on my machine" or "will be testable once a later feature lands" are not acceptable;
  if a feature cannot be tested in isolation, its scope MUST be cut until it can.

**Rationale**: The plan commits to a weekly demoable increment with an explicit
Definition of Done. Independent testability is what makes that cadence honest and keeps
risk visible early instead of accumulating into integration debt.

### II. Verified Against Standard Sample Media

Every audio-handling feature MUST be validated against the project's fixed set of standard
sample files (PCM, BWF, MPEG1L2) as the canonical test input.

- The standard sample set is the shared source of truth for "correct" behavior; tests and
  manual verification MUST reference it, not ad-hoc local files.
- Supported formats/codecs MUST be confirmed before a feature claims format support; reading
  the BWF and MPEG1L2 samples correctly is a hard acceptance criterion where applicable.
- Vietnamese-language content (Unicode, diacritics) MUST be part of the sample set for
  search, metadata, and speech-to-text features.

**Rationale**: A fixed sample set makes results reproducible and comparable across sprints,
streams, and team members, and turns "it sounds right" into a repeatable check.

### III. Feature Flags & Zero Regression

Unfinished or in-progress work MUST sit behind feature flags so it stays hidden and never
blocks features that already work.

- Merging a feature MUST NOT break any existing feature; the regression test suite MUST pass
  before merge.
- Work proceeds in build order easy → hard (file management and UI first, the editing engine
  in the middle, AI last); higher-risk work MUST NOT destabilize already-shipped foundations.
- A flag that is permanently on with no off-path MUST be removed once its feature is accepted,
  to avoid dead configuration.

**Rationale**: The plan mandates feature flags and a non-breaking, layered build order so the
growing system stays continuously demoable while the riskiest engine work is in flight.

### IV. Non-Destructive Editing by Default

The audio editor MUST operate non-destructively on an EDL/segment model; the original media
MUST remain recoverable until the user explicitly commits a destructive export or overwrite.

- Edit operations (cut, paste, fade, gain, effects, etc.) MUST be representable as
  EDL/segment state that can be saved, reopened, and continued.
- Undo/redo MUST restore exact prior state for supported operations.
- Auto-save and crash recovery MUST be able to restore an in-progress editing session.

**Core mandate is unconditional.** The non-destructive EDL/segment model — original media stays
recoverable, and edit state is saveable, reopenable, and continuable — applies from the first
editor sprint (Sprint 15 / feature 023) onward and admits no exception.

**Phased applicability of the undo/redo and session-recovery clauses.** The undo/redo clause and
the auto-save/crash-recovery clause bind from the sprint that ships the corresponding capability —
undo/redo from Sprint 16, auto-save/crash-recovery from Sprint 24 — and do NOT apply to earlier
editor sprints that deliver only the framework/model (e.g. Sprint 15, which has no destructive
operations, no undo, and no auto-save). The sprint that introduces undo-eligible operations, or an
in-progress editing session that could be lost, MUST carry explicit acceptance criteria proving the
matching clause is satisfied; introducing such capability without its clause is a violation. This
phasing narrows *when* the two clauses take effect — it never weakens them once in effect, and never
relaxes the unconditional core mandate above.

**Rationale**: Non-destructive EDL editing is the architectural foundation of the editor
(S21 onward); it is what makes undo/redo, virtual EDL files, and safe iteration possible. Tying the
undo and session-recovery clauses to the sprint that delivers each capability keeps the principle
honest — the guarantee against data loss holds from day one, while undo and recovery are demanded
exactly when the operations that need them exist, matching the layered build order (Principle III).

### V. Performance Budgets as Acceptance Gates

Real-time and large-file performance targets are acceptance criteria, not afterthoughts.

- Real-time record/playback latency MUST meet the agreed acceptance threshold; the in-browser
  editing PoC (S1–S3) is the go/no-go gate for the Web stream and MUST pass before R2 begins.
- Editing long files and many tracks MUST remain responsive within defined limits; perceived
  lag is a defect.
- Where a quantitative threshold is not yet fixed (e.g., latency target, noise-reduction
  quality, Vietnamese STT accuracy), it MUST be set via a spike BEFORE the feature is
  considered complete, and the feature judged against it.

**Rationale**: Latency is identified as the single biggest risk and the decision gate for the
whole Web stream; treating performance as a gate prevents shipping a technically-complete but
unusable editor.

### VI. Repository Architecture & API-First Contracts

Every file in the project MUST live under one of five top-level directories, chosen by the
file's role. There is no sixth bucket; if something does not fit, the layout is amended by
constitution amendment, not by ad-hoc placement.

- **`docs/`** — all project documentation. The subfolder **`docs/api/`** holds every API
  definition for the project, authored as **OpenAPI** documents (Swagger-compatible,
  `.yaml`/`.json`). API contracts are documented here FIRST and are the source of truth that
  back-end and front-end MUST conform to.
- **`src/`** — all back-end code.
- **`apps/`** — all front-end code (Web client and Mobile client).
- **`infrastructure/`** — all DevOps and infrastructure code/scripts. Database work is
  organized per database type, each in its own folder, and each such folder contains a
  `migration/` folder holding that database's migration scripts (e.g.
  `infrastructure/<db-type>/migration/`).
- **`tests/`** — back-end test projects. Front-end tests stay co-located with the front-end
  code under `apps/` per that toolchain's convention.

Mandatory rules:

- New code MUST be placed in the correct top-level directory; misplaced files are a review
  blocker.
- Any new or changed HTTP/RPC API MUST have a corresponding OpenAPI definition under
  `docs/api/` updated in the same change set as the implementation; an endpoint without a
  committed OpenAPI contract is not done.
- All database schema changes MUST be delivered as migration scripts under the appropriate
  `infrastructure/<db-type>/migration/` folder; no out-of-band/manual schema edits.

**Rationale**: A single, predictable layout keeps a multi-stream project (back-end, Web,
Mobile, AI, infra) navigable and makes ownership obvious. API-first OpenAPI contracts let the
front-end, back-end, and mobile streams develop in parallel against an agreed interface, and
versioned migration scripts make database changes reproducible across dev/staging/production.

### VII. Living Documentation & Constitution Upkeep

Documentation, architecture references, and this constitution MUST track the code. Because
implementing a feature can change the codebase substantially, every feature includes an
explicit documentation-sync step before it is considered done.

- Implementing a feature MUST include a final step that reviews and updates: the OpenAPI
  contracts in `docs/api/` for any changed interface, the affected architecture/design docs,
  and any code-level conventions or best practices the work established or revised.
- When the actual architecture or an adopted best practice diverges from what this constitution
  states, the divergence MUST be resolved by EITHER bringing the code back into line OR amending
  the constitution (per Governance) — it MUST NOT be left silently inconsistent.
- New conventions discovered during implementation (patterns, naming, tooling, review rules)
  MUST be captured in the appropriate doc (or, if project-wide and binding, proposed as a
  constitution amendment) rather than living only in one person's head or a single PR.
- A change that materially alters code without updating the affected docs/contracts is
  incomplete and MUST NOT be merged.

**Rationale**: Specs and constitutions rot the moment code moves on. Treating documentation
sync as a required implementation step — and reconciling drift against this constitution — keeps
the written architecture trustworthy as a source of truth instead of an aspirational artifact.

### VIII. Test-First Development (NON-NEGOTIABLE)

Every change is developed test-first. The failing test is written and seen to fail BEFORE the
implementation that makes it pass.

- The cycle is strict **red → green → refactor**: write a test that expresses the desired behavior,
  run it and confirm it fails for the right reason (red), write the minimum code to pass (green),
  then refactor with the test as a safety net.
- An implementation task MUST NOT be started before its covering test exists and fails; tasks are
  ordered so test tasks precede their implementation tasks within each user story.
- Tests are NOT optional. Prefer fast unit tests at the Domain/Application layers first, then
  integration tests at boundaries (API/contract), then end-to-end for the user journey.
- A change whose tests were written after (or alongside) the code without a verified failing state
  does not satisfy this principle; reviewers MUST be able to see the test preceded the code.

**Rationale**: Test-first turns each requirement into an executable specification, prevents
untestable designs, and guarantees every behavior has a regression guard. Combined with the DDD
layering (Platform Constraints), the framework-free Domain/Application layers make red-green cycles
fast and cheap, so TDD accelerates rather than slows delivery.

## Platform & Technology Constraints

- **Web is the primary editing surface.** Real-time record/playback and multitrack editing in
  the browser are the core requirement and MUST be proven before deep editor investment.
- **Mobile is a lightweight client.** It supports browse, search, listen, download, and record
  only (item 19); editing is explicitly out of scope unless formally re-scoped.
- **AI is a standalone, asynchronous service.** AI capabilities (noise reduction, silence
  detection, Vietnamese STT) MUST run as a separate service behind a job-queue interface with
  standardized media input/output, so they can evolve in parallel without coupling to the
  editor's runtime.
- **Back-end follows Domain-Driven Design.** The back-end MUST use DDD with an onion dependency
  rule (Domain ← Application ← Infrastructure/Presentation, dependencies inward only), bounded
  contexts per module, and business logic in the Domain/Application layers — never in controllers or
  persistence code. The full, authoritative back-end standard (C# / .NET 10 + DDD best practices)
  lives in [constitution-csharp-backend.md](constitution-csharp-backend.md); for the front-end, see
  [constitution-frontend.md](constitution-frontend.md).
- **Shared UI foundation first.** A design system and shared component library (with dark/light
  theme) are built early (S5); all later UI MUST reuse shared components rather than introduce
  one-off styling.
- **Format & language support.** PCM, BWF, and MPEG1L2 are first-class; the exact codec list
  and any transcoding / Dalet-Netia integration depth MUST be confirmed by spike before
  relevant sprints. Vietnamese (Unicode) support is required across search, metadata, and STT.

### Repository Layout (per Principle VI)

```text
docs/                 # all documentation
  api/                # OpenAPI / Swagger API definitions (source of truth)
src/                  # back-end code
apps/                 # front-end code (Web + Mobile)
infrastructure/       # DevOps, scripts, and database work
  <db-type>/          # one folder per database type
    migration/        # migration scripts for that database
tests/                # back-end test projects (front-end tests live under apps/)
```

## Front-End Engineering Standards (React + Tailwind CSS v4)

All front-end code under `apps/` is governed by a dedicated, authoritative document:
[constitution-frontend.md](constitution-frontend.md). It makes React best practices and Tailwind
CSS v4 best practices binding (component architecture, type safety, state/effects discipline,
performance, accessibility, i18n, CSS-first Tailwind theming, testing, tooling/security). Those
rules are a review blocker for `apps/` changes and are kept in sync with this constitution per
Principle VII; where they overlap, this constitution's core principles take precedence.

## Development Workflow & Quality Gates

- **Definition of Done (every feature):** developed test-first (red-green-refactor per Principle
  VIII, tests written and seen failing before the implementation); runs end-to-end on staging; has
  ≥1 automated test and ≥1 manual test scenario over sample files; passes the regression suite; has
  a documented independent-test note; ships a manual UI test checklist (see below); completes the
  documentation-sync step (Principle VII) — OpenAPI contracts, architecture docs, and conventions
  updated, and any constitution drift reconciled; is reviewed and merged to main after automated
  tests pass.
- **Manual UI test checklist after implementation.** After a feature is implemented, the team MUST
  generate a manual UI test checklist that lets a user validate the feature in the real UI —
  concrete step-by-step actions and expected results, in plain language, covering the feature's
  acceptance scenarios and key edge cases. The checklist MUST be produced before the feature is
  considered done and SHOULD be saved alongside the feature's artifacts (e.g., generated via
  `/speckit-checklist`).
- **Spike before ambiguity.** Any sprint carrying a "Needs further investigation" item MUST
  begin with a short spike (~0.5–1 day) to resolve that point before implementation.
- **Review & merge.** Code MUST be reviewed and automated tests MUST pass before merge to main;
  unreviewed or red-test merges are prohibited.
- **High-risk buffer.** Audio-engine sprints (the heaviest, riskiest work) carry an explicit
  schedule buffer and SHOULD prefer a working narrow slice over a broad unverified one.

## Governance

This constitution supersedes other working practices where they conflict. It is the baseline
against which plans, specs, tasks, and reviews are judged.

- **Compliance.** All plans and reviews MUST verify compliance with these principles. A feature
  that violates a NON-NEGOTIABLE principle MUST NOT be accepted.
- **Complexity justification.** Any deviation or added complexity MUST be justified in the
  relevant plan's Complexity Tracking / Constitution Check section, with the simpler
  alternative explained and rejected on record.
- **Amendments.** Amendments require a written rationale, review/approval, and a migration note
  for any affected in-flight work. Versioning follows semantic versioning:
  - **MAJOR** — backward-incompatible governance changes or principle removals/redefinitions.
  - **MINOR** — a new principle or section, or materially expanded guidance.
  - **PATCH** — clarifications, wording, and non-semantic refinements.
- **Runtime guidance.** Use the current `plan.md` and the agent context file (`CLAUDE.md`) for
  day-to-day technology and process guidance; neither may contradict this constitution.

**Version**: 1.7.0 | **Ratified**: 2026-06-16 | **Last Amended**: 2026-07-09
