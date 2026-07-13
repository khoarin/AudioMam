# Contracts: Editor Level & Time Processing (Sprint 21, spec 031)

**No HTTP API delta. No database migration.**

This feature is **entirely front-end**. Every operation (gain, fade, normalize, pan/volume,
time-stretch) is expressed as **client-owned EDL/segment state**. The EDL envelope is a Zod-validated,
32 KB-capped **opaque `jsonb` persisted verbatim in `editor.edits`** — the **server never parses it**
— so adding per-segment processing fields is a purely client-side, backward-compatible version bump
(`v5 → v6`), exactly like the v3/v4/v5 bumps before it.

Consequently, per Principle VI, this directory records **the absence of a contract change** rather
than a new OpenAPI document:

- **No new or changed endpoint.** The existing edit save/load path (`/api/editor/edits`) carries the
  v6 envelope with no shape change at the HTTP boundary (still `{ version, timeline, tracks }`).
- **No new persisted schema / no migration.** `editor.edits` stores the envelope as-is; the 32 KB
  `EditDocument` cap is unaffected (five small numeric fields per segment).
- **The one client contract** — the envelope shape itself — is specified in
  [`edl-envelope-v6.md`](edl-envelope-v6.md).

If a future sprint needs the server to understand processing (e.g. server-side render/export beyond
spec 029), that sprint introduces the contract + migration at that time; Sprint 21 does not.
