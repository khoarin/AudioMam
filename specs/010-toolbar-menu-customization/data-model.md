# Phase 1 Data Model: Toolbar & Menu Customization (Sprint 6)

S6 introduces **no back-end model, no DB, and no API**. The only state is **front-end UI state** in
`apps/web`: two static registries (commands + the built-in icon set), one **persisted** customization store
(localStorage), and the reused session-only View visibility. All types are strict TypeScript (§II); no
`any`. Field shapes below are the contract for `features/shell/types.ts` and the new registries/store.

---

## Entity: Command *(static — `commandRegistry.ts`)*

A named, invocable (or not-yet-active) action exposed in the menu bar and/or the toolbar catalog. The fixed
source set both surfaces draw from.

| Field | Type | Notes |
|---|---|---|
| `id` | `CommandId` (string union) | Stable identifier; the key persisted in `toolbarStore` order/overrides |
| `labelKey` | `string` | i18n key under `shell.*` (en + vi) — never a raw string (§VII) |
| `defaultIcon` | `IconId` | Default icon id (resolved via `iconRegistry`); the shipped icon for this command |
| `group` | `MenuGroup` | `'file' \| 'edit' \| 'effects' \| 'view' \| 'tools'` — which menu it lives under |
| `kind` | `CommandKind` | Discriminated: `'placeholder'` (no action yet, renders disabled) or `'action'` (real handler) |
| `invoke` | `() => void` *(only when `kind === 'action'`)* | Real handler (e.g. open Customize, View toggle); absent/ignored for placeholders |
| `toolbarDefault` | `boolean` | Whether this command is in the **shipped default** toolbar set |
| `toolbarOrder` | `number` *(when `toolbarDefault`)* | Default left-to-right order seed |

- **`CommandKind` discriminated union** drives rendering: `placeholder` → `InertControl` (disabled,
  `aria-disabled`, "not yet available"); `action` → interactive control/menu item (D4/FR-010).
- **Validation rules**: every `id` unique; every `labelKey` resolvable in both locales; `defaultIcon`
  exists in `iconRegistry`; an `action` command MUST define `invoke`; a `placeholder` MUST NOT be
  invocable.

## Entity: Icon (built-in set) *(static — `iconRegistry.ts`)*

The curated subset of lucide-react icons available for buttons and for icon replacement (FR-006/Q1). Custom
uploaded images are **out of scope**.

| Field | Type | Notes |
|---|---|---|
| `id` | `IconId` (string union) | Stable, **serializable** id stored in `toolbarStore` overrides |
| `component` | `LucideIcon` | The lucide component rendered |
| `labelKey` | `string` | i18n accessible name for the icon in the picker (`shell.iconPicker.*`) |

- **Validation rules**: `id` unique; the set is finite and curated (not the whole lucide catalog); every
  `Command.defaultIcon` and every stored override MUST be a member — an unknown override id falls back to
  the command's `defaultIcon` (no broken icon).

## Entity: ToolbarConfig *(persisted — `toolbarStore.ts`, localStorage key `audiomam-toolbar`)*

The user's customization of the toolbar. **The one persisted entity this sprint** — a single client-side,
per-browser preference (FR-007/Q3), following the `themeStore` `persist` pattern. **Not** server state, not
URL state, not a Workspace snapshot (S7).

| Field | Type | Notes |
|---|---|---|
| `shown` | `CommandId[]` | Ordered list of command ids currently on the toolbar (order = left-to-right) |
| `iconOverrides` | `Record<CommandId, IconId>` | Per-button icon replacement; absent ⇒ use `command.defaultIcon` |

**Actions (store API):**

| Action | Signature | Effect |
|---|---|---|
| `addButton` | `(id: CommandId, atIndex?: number) => void` | Insert a not-shown command into `shown` (no duplicate); default appends |
| `hideButton` | `(id: CommandId) => void` | Remove from `shown` (returns it to the available catalog) |
| `reorder` | `(id: CommandId, dir: 'up' \| 'down') => void` | Move one position; clamped at ends (keyboard-operable reorder) |
| `setIcon` | `(id: CommandId, icon: IconId) => void` | Set/replace the icon override for a button |
| `resetIcon` | `(id: CommandId) => void` | Clear a single override → back to default icon |
| `resetToDefault` | `() => void` | Restore the shipped default `shown` (from `commandRegistry`) and clear all overrides |

- **Default / seeding**: a fresh browser (no persisted value) initializes `shown` from
  `commandRegistry` (`toolbarDefault` ids in `toolbarOrder`) and `iconOverrides = {}`.
- **Derived (not stored)**: the **available (hidden) catalog** = all `commandRegistry` ids **not** in
  `shown`; the **effective icon** of a button = `iconOverrides[id] ?? command.defaultIcon`.
- **Persistence**: `persist` middleware, key `audiomam-toolbar`, JSON localStorage; rehydrates on load
  (FR-007). An empty `shown` is valid — the toolbar row stays present and usable (FR-014, edge case).
- **Validation / migration**: on rehydrate, drop any `shown` id or override key not in the current
  `commandRegistry`, and any override value not in `iconRegistry` (graceful forward-compat; no crash, no
  broken icon).

## Entity: MenuBar structure *(static — derived from `commandRegistry`)*

The fixed set of top-level menus and the commands grouped under each. **Structure is shipped/fixed in S6**
(Q2) — not user-customizable.

| Field | Type | Notes |
|---|---|---|
| `groups` | `MenuGroup[]` | Top-level menus in fixed order (e.g. file, edit, effects, view, tools) |
| (per group) | `Command[]` | `commandRegistry` filtered by `group`, in registry order |

- The **View** group reuses the existing `ViewMenu` checkbox-toggle logic over `panelLayoutStore`
  (`menuitemcheckbox` + `aria-checked`), folded into the `Menubar` (FR-009 — no show/hide regression).
- A **`tools`** (or equivalent) group hosts the **"Customize toolbar…"** `action` command that opens
  `CustomizeToolbar`.

## Reused (unchanged): PanelVisibility *(session-only — `panelLayoutStore.ts`)*

The View menu's show/hide state. **Unchanged** by S6 and remains **session-only** (no persist) — S6 only
*reads/toggles* it through the folded-in View menu (FR-009). Listed to make explicit that S6 does **not**
make panel layout persist; only the toolbar config persists.

---

## Relationships & invariants

- `commandRegistry` is the **single source** for both the menu bar (by `group`) and the toolbar default set
  + available catalog. `toolbarStore` references commands **by id only**.
- A command is in **exactly one** of {shown on toolbar, available catalog} at any time (derived from
  `shown`). Add/hide moves it between the two; no duplicates.
- **Single ownership of persistence**: only `toolbarStore` persists (localStorage); `panelLayoutStore` and
  the S3–S5 dock/`autoHideStore` stay session-only. No layout state is serialized by S6 (FR-015).
- Effective icon and available-catalog are **derived**, never stored twice (§III no-duplication).

## State transitions (toolbar customization)

```text
default (seeded from registry)
   │  addButton(id)          → shown += id            (id leaves available catalog)
   │  hideButton(id)         → shown -= id            (id returns to available catalog)
   │  reorder(id, up|down)   → shown order changes
   │  setIcon(id, icon)      → iconOverrides[id] = icon
   │  resetIcon(id)          → delete iconOverrides[id]
   ▼  resetToDefault()       → shown = default, iconOverrides = {}
persisted to localStorage on every change → rehydrated unchanged on reload
```

No audio, no EDL, no server entities. Everything above is front-end UI/preference state.
