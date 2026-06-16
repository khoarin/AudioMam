<!--
SYNC IMPACT REPORT
==================
Version change: 1.3.0 → 1.4.0
Rationale: MINOR — two additive, backward-compatible rules: (1) the back-end MUST follow
Domain-Driven Design (new Platform & Technology Constraints bullet); (2) every feature MUST
produce a manual UI test checklist after implementation for the user to validate in the real UI
(new Development Workflow & Quality Gates rule + Definition-of-Done step). No existing principle
was removed or redefined.

Principles:
  I.    Independently Testable Increments (NON-NEGOTIABLE)   — unchanged
  II.   Verified Against Standard Sample Media               — unchanged
  III.  Feature Flags & Zero Regression                      — unchanged
  IV.   Non-Destructive Editing by Default                   — unchanged
  V.    Performance Budgets as Acceptance Gates              — unchanged
  VI.   Repository Architecture & API-First Contracts        — unchanged
  VII.  Living Documentation & Constitution Upkeep           — unchanged

Sections:
  - Platform & Technology Constraints      — AMENDED: added "Back-end follows Domain-Driven Design"
  - Development Workflow & Quality Gates   — AMENDED: added manual UI test checklist rule + DoD step
  - Governance                             — unchanged

Templates requiring updates:
  ✅ .specify/templates/plan-template.md   — Constitution Check is generic; remains compatible.
  ✅ .specify/templates/spec-template.md    — no token changes.
  ✅ .specify/templates/tasks-template.md   — no token changes (categories not hardcoded); feature
                                             tasks should add a "generate UI test checklist" task.
  ✅ .specify/templates/checklist-template.md — generic; the UI test checklist can be produced via
                                             /speckit-checklist; compatible.
  (No .specify/templates/commands/ directory present.)

Propagated to feature artifacts:
  ⚠ specs/001-project-infrastructure/plan.md — already specifies DDD; no change needed.
  ⚠ specs/001-project-infrastructure/tasks.md — added a post-implementation "generate manual UI
    test checklist" task in the same change.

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

**Rationale**: Non-destructive EDL editing is the architectural foundation of the editor
(S21 onward); it is what makes undo/redo, virtual EDL files, and safe iteration possible.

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

## Platform & Technology Constraints

- **Web is the primary editing surface.** Real-time record/playback and multitrack editing in
  the browser are the core requirement and MUST be proven before deep editor investment.
- **Mobile is a lightweight client.** It supports browse, search, listen, download, and record
  only (item 19); editing is explicitly out of scope unless formally re-scoped.
- **AI is a standalone, asynchronous service.** AI capabilities (noise reduction, silence
  detection, Vietnamese STT) MUST run as a separate service behind a job-queue interface with
  standardized media input/output, so they can evolve in parallel without coupling to the
  editor's runtime.
- **Back-end follows Domain-Driven Design.** The back-end MUST be structured with DDD using a
  layered/onion dependency rule: a Domain layer (entities, value objects, aggregates, domain
  services, and repository/port interfaces) that depends on nothing; an Application layer
  (use cases) depending only on Domain; and Infrastructure/Presentation layers that implement the
  Domain's ports and wire composition. Dependencies point inward only. Each module is modeled as a
  bounded context. Business logic MUST live in the Domain/Application layers, not in controllers or
  persistence code.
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

## Development Workflow & Quality Gates

- **Definition of Done (every feature):** runs end-to-end on staging; has ≥1 automated test and
  ≥1 manual test scenario over sample files; passes the regression suite; has a documented
  independent-test note; ships a manual UI test checklist (see below); completes the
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

**Version**: 1.4.0 | **Ratified**: 2026-06-16 | **Last Amended**: 2026-06-16
