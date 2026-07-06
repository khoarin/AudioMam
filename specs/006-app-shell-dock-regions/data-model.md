# Phase 1 Data Model: App Shell & Dock Regions (Sprint 2)

**Nature**: Front-end **view models only**. There is **no persistence, no database, no API entity**
this sprint. The only server data in play is the existing feature-flag list (`GET /features`), read
through TanStack Query — not modeled or copied here. The structures below are typed config/props that
drive the static shell.

## Entity: Region

A named slot in the main area. Closed set (discriminated by literal union).

| Field | Type | Notes |
|---|---|---|
| `id` | `'left' \| 'center' \| 'right' \| 'bottom'` | The four dock regions (FR-003) |
| `labelKey` | `string` | i18n key for the region's accessible name (`shell.region.*`) |

- **Rules**: Exactly four regions; order and default placement follow the mockup. Regions are
  **static** this sprint — not resizable/movable/hideable (FR-009).
- **State transitions**: none (static).

## Entity: PanelDefinition (registry entry)

A registered product surface. The static `panelRegistry` is an ordered list of these and is the
**single source of the region map** (SC-007).

| Field | Type | Notes |
|---|---|---|
| `id` | `PanelId` (string literal union) | Stable identity: `folderTree`, `search`, `clipbin`, `editor`, `effects`, `info`, `segment`, `mixer` |
| `titleKey` | `string` | i18n key for the panel title (`shell.panel.*`) |
| `region` | `Region['id']` | Default region placement (per mockup) |
| `flag?` | `string` | Optional runtime feature-flag name gating *content* (only `editor` uses `'Editor'`) |
| `group?` | `string` | Optional grouping for the right-side tab strip (`effects`/`info`/`segment` share one) |

- **Default region map** (FR-004, from `docs/mockup/edit-page.html`):

  | Panel id | Title (en) | Region | Flag | Group |
  |---|---|---|---|---|
  | `folderTree` | Folders | `left` | — | — |
  | `search` | Search | `left` | — | — |
  | `clipbin` | Clipbin | `left` | — | — |
  | `editor` | Editor | `center` | `Editor` | — |
  | `effects` | Effects | `right` | — | `inspector` |
  | `info` | Info (AM form) | `right` | — | `inspector` |
  | `segment` | Segment | `right` | — | `inspector` |
  | `mixer` | Mixer | `bottom` | — | — |

- **Rules**:
  - Every entry renders a placeholder this sprint (FR-005). The `editor` entry's content is upgraded
    to the `005` mock when its `flag` is enabled (FR-015); all others ignore `flag` (none set).
  - **File browser is NOT a registry entry** (FR-014) — it folds into the left navigation later.
  - `group` entries in the same region render as a **tab strip** (right side: Effects / Info / Segment),
    matching the mockup; tabs here are presentational (no drag/regroup — that's S4).
- **State transitions**: none (static registry).

## Entity: PlaceholderState

The visual state a panel body shows this sprint.

| Variant | Meaning | Rendered by |
|---|---|---|
| `not-available` | Neutral "coming soon / not yet available" body (FR-005) | `PanelPlaceholder` |
| `mock` | Visual-only mock content (Editor panel, flag on) (FR-015) | `EditorPanel` → reused `005` blocks |

- **Rule**: `not-available` is the default for all panels; `mock` applies only to `editor` when the
  `Editor` flag is on. No panel exposes working data/controls (FR-005).

## Entity: StatusBarSlot

A labeled, **static** indicator in the footer status bar (FR-006), mirroring the mockup.

| Field | Type | Notes |
|---|---|---|
| `id` | `'save' \| 'selection' \| 'dock' \| 'format'` | Slot identity |
| `labelKey` | `string` | i18n key (`shell.status.*`) |
| `value` | `string` (static/sample) | Sample text per mockup (e.g. "Saved", "48 kHz") — not live (this sprint) |

- **Rule**: Slots are static/sample; the status bar reserves the place for live status in later
  sprints. No live wiring this sprint.

## Entity: HeaderModel (app bar, tier 1)

Presentational composition (FR-002). Not persisted.

| Part | Behavior this sprint |
|---|---|
| Brand identity | Static brand mark + app name |
| Menu labels (`menubar`) | Tệp / Sửa / Hiển thị / Hiệu ứng — **inert** placeholders (real menus = S6) |
| `DocumentTitle` | **Static sample title** (FR-016), not real document state |
| `WorkspaceSelector` | Inert chip (real workspaces = S7) |
| Notifications | Inert button |
| `ThemeToggle` | **Functional** (reuses existing theme system) |
| `AccountMenu` | Account icon → **functional Sign out** (reused); no "Folder management" target (route retired) |

## Non-entities (explicitly out of scope this sprint)

- **No layout/workspace persistence model** (FR-009; S7).
- **No panel position/size/visibility state** (FR-009; S3–S5).
- **No folder/file/search/effect/mixer data models** — those arrive when each panel is filled.
- **No new API request/response shapes** — `GET /features` is unchanged (see
  [contracts/features-flag.md](contracts/features-flag.md)).
