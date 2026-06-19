# Phase 1 Data Model: Editor Layout Shell (Sprint 3A)

This sprint is **front-end only with no persistence, no API payloads, and no audio/EDL model**. The
"data" here is therefore (a) the **front-end view models** the mock content and regions are typed
against — shaped like the real data later sprints will supply, so components populate in place
(FR-012) — and (b) the **client state** (feature flag + active shell). No database tables, no DTOs,
no migrations.

## A. Client state

### FeatureFlag (existing — reused)

Already defined in `apps/web/src/lib/apiClient.ts`; surfaced by `GET /features`.

| Field | Type | Notes |
|-------|------|-------|
| `name` | `string` | e.g. `"Editor"`, `"Catalog"` |
| `enabled` | `boolean` | runtime state from `FeatureManagement` config |

- `useFeatureFlag(name)` — TanStack Query hook over `getFeatures()`; returns `{ enabled, isPending }`.
  Server state only (front-end §III); no flag value is stored in Zustand.

### NavState (new — Zustand `navStore`)

Active app shell. UI state only — never holds server data.

| Field | Type | Values | Notes |
|-------|------|--------|-------|
| `shell` | `'editor' \| 'management'` | initial = `editor` when `Editor` flag on, else `management` | set by `AppRoot` from the flag; `goToManagement()` switches to `management` (account-menu Folder management) |

## B. Front-end view models (typed mock content)

These types live with the editor feature (`mockEditorContent.ts`) and the shared blocks. They are the
**contract later real data conforms to** — the same shapes a decode/engine sprint will produce — so
swapping mock → live data needs no layout change (FR-012). All values this sprint are static/visual.

### EditorTrack

| Field | Type | Notes |
|-------|------|-------|
| `id` | `string` | stable key |
| `name` | `string` | mock label (Unicode/Vietnamese + long-label safe, FR-010) |
| `clips` | `EditorClip[]` | sample clip blocks on the lane |
| `states` | `TrackStates` | arm/solo/mute/record indicators (visual only) |

### EditorClip

| Field | Type | Notes |
|-------|------|-------|
| `id` | `string` | stable key |
| `label` | `string` | mock clip name |
| `start` | `number` | lane-relative position (arbitrary units — purely visual placement) |
| `length` | `number` | block width (visual) |
| `selected` | `boolean` | drives `clip` vs `clip-selected` token (one sample selected to show the palette) |

### TrackStates

| Field | Type | Notes |
|-------|------|-------|
| `arm` | `boolean` | → `state-arm` token (visual chip) |
| `solo` | `boolean` | → `state-solo` token |
| `mute` | `boolean` | → `state-mute` token |
| `record` | `boolean` | → `state-record` token |

All `false`/at-rest by default; a couple set on mock tracks to exercise the state palette. Toggling
them does nothing functional this sprint (inert).

### MeterReading

| Field | Type | Notes |
|-------|------|-------|
| `id` | `string` | per-channel key |
| `level` | `number` | static "at rest" value (low) → renders `meter-low`/`mid`/`high` bands |

### WaveformState

| Field | Type | Notes |
|-------|------|-------|
| `status` | `'empty'` | only value this sprint — drives the "no audio loaded" placeholder |

## C. Region inventory (named structural areas — FR-001)

Each region is a shared/owned component populated by a later sprint in place (FR-012). Not data, but
the structural contract the layout guarantees:

| Region | Component | This sprint | Later (S18+) |
|--------|-----------|-------------|--------------|
| Editor header | `EditorHeader` | menu bar (placeholders) + language/theme + account menu | unchanged chrome |
| Menu bar | `EditorMenuBar` (`menubar`) | File ▸ *Import file…* etc. — inert | wired to real actions |
| Account menu | `AccountMenu` | Sign out + Folder management (functional) | + more account actions |
| Toolbar / transport | `TransportBar` | play/stop/record — inert | real transport |
| Timeline ruler | `TimelineRuler` | static ruler | zoom/scroll-synced ruler |
| Track lane area | `EditorTimeline` + `TrackLane` | mock tracks | real tracks/lanes |
| Track header | `TrackHeader` | name + state chips (visual) | functional track controls |
| Clip block | `ClipBlock` | sample clips | real EDL clips |
| Waveform region | `WaveformCanvas` / `WaveformPlaceholder` | "no audio loaded" | real waveform render |
| Level meters | `MeterBridge` / `LevelMeter` | at rest | live metering |

## D. Validation / invariants (this sprint)

- **No behavior**: interacting with any placeholder (transport, menu-bar item, clip, track state)
  produces **no** audio/record/edit/import/persistence and **no** error (FR-005/SC-003). Functional
  exceptions: language, theme, and the account-menu **Sign out** / **Folder management**.
- **Tokens only**: every visible element resolves to a shared component or design token, including the
  editor-ready tokens — no ad-hoc colors (FR-004/SC-002/SC-008).
- **Flag gate**: when `Editor` is off, none of these components render and the folder view is the
  landing (FR-003/SC-004).
- **Unicode**: all label fields render Vietnamese diacritics and over-long values without corruption
  or layout break (FR-010).

No persistence, no server round-trips beyond the existing `GET /features`. No EDL, no undo/redo (those
arrive with the engine, S18+).
