# Specification Quality Checklist: Editor Crossfade & Merge, Save File & Virtual EDL

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-07-13
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Items marked incomplete require spec updates before `/speckit-clarify` or `/speckit-plan`.
- Scope/data-model decisions **confirmed via `/speckit-clarify` (Session 2026-07-13)** and recorded in the spec's Clarifications section. Round 1 (scope/data-model): (1) "Save" writes **into** the catalog (new managed file) as the mirror image of Export/spec 029; (2) **merge** bounces to an **internal edit-owned asset — not a browsable catalog file** — and stays a pure timeline op; (3) the **virtual EDL file** is a **new first-class catalog file kind** (no rendered media, browsable/openable); (4) a crossfade over abutting segments **auto-creates the overlap** by pulling the incoming segment earlier. Round 2 (interaction/lifecycle): (5) overlap resolution uses an **inline chooser** (Crossfade/Overwrite), not a mode or modifier; (6) rendered saves offer a **PCM WAV / BWF format chooser** this sprint; (7) saving either file kind **records a standard history/creation event** (Sprint 11/18); (8) re-saving a reopened virtual EDL **updates the same file in place** (Save-as-new mints a new one). Round 3 (render contents/integrity): (9) a multi-track **Save selection** renders a **mixdown of all tracks in the range**; (10) a **cross-track merge** lands on the **topmost involved track** and never auto-deletes emptied tracks; (11) deleting a source referenced by a virtual EDL **warns via the Sprint-10 delete-constraints** (confirm to proceed, no silent break, no hard block).
- Unlike Sprint 21 (client-only EDL bump to v6), this sprint's save-into-catalog and virtual-EDL-file features imply **server contract/schema changes** (catalog file creation from an edit; a virtual/EDL file kind) — flagged in FR-010 / FR-012 for the planning phase to detail OpenAPI + migration per Principles VI/VII. The EDL envelope itself bumps to **v7** but stays a client-owned opaque envelope.
- The FR notation used here follows the established Sprint-15–21 house style (FR-###, mandatory Overview/Assumptions sections) rather than the bare template; this matches sibling specs 029 and 031.
