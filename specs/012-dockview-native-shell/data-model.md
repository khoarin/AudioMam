# Data Model: Native Dockview Shell

This feature has **no persisted or server data**. The live layout is owned by Dockview at runtime (§III single source of truth); the only app-held state is a session-only view-menu visibility map. Types live in `apps/web/src/features/shell/`.

## Runtime entities (Dockview-owned, not stored)

### Panel
A single content unit shown in a group.

| Field | Type | Notes |
|-------|------|-------|
| id | `PanelId` | Stable identity: `folderTree \| search \| clipbin \| editor \| effects \| info \| segment \| mixer` |
| component | `'panel'` | Single registered renderer (`DOCK_PANEL_COMPONENT`); body chosen by `params.panelId` |
| title | string | From i18n key `shell.panel.*` (§VII) |
| params | `DockPanelParams` | `{ panelId, titleKey }` — typed (§II) |

Lifecycle: created by `api.addPanel`; closed by `panel.api.close()`; moved by `panel.api.moveTo({ group, position, index })`. **No panel is pinned/locked** (FR-013).

### Group
A Dockview container of one or more panels with a native tab bar.

| Field | Type | Notes |
|-------|------|-------|
| (Dockview-managed) | — | Created automatically when panels are added/split |
| location | `'grid' \| 'floating' \| 'popout'` | Read via `group.api.location`; drives the a11y float/re-dock command |

Lifecycle: split via native DnD or `addPanel` with a `direction`; floated via native float control / `addFloatingGroup`. Not mirrored into app state.

### Default Arrangement
The known-good starting layout, derived from `panelRegistry`, built on first load and on reset (FR-007/FR-008). See `plan.md` → "Default Arrangement". Pure function of the registry — no stored snapshot.

## App-held state (session only)

### PanelVisibility (Zustand, no `persist`)
Drives the View menu and native add/remove (FR-009).

| Field | Type | Notes |
|-------|------|-------|
| visibility | `Record<PanelId, boolean>` | `true` = panel present in dock; toggling adds/closes the native panel |

Validation / rules:
- Default: all panels `true`.
- Toggling off → `getPanel(id)?.api.close()`; toggling on → `addPanel` at default placement.
- **All panels are hideable** now (including `editor`) — `PanelDefinition.hideable` is `true` for every entry (FR-013).
- Not persisted (resets on reload, FR-007).

## Type changes (`types.ts`)

**Keep**: `PanelId`, `PanelDefinition` (drop `group`/region-specific assumptions as needed but keep `id`/`titleKey`/`region`/`flag`/`hideable`), chrome types (`MenuGroup`, `CommandId`, `IconId`, `Command`, `ToolbarConfig`, `StatusBarSlot`).

**Remove** (dock-internal vocab for deleted behavior): `CollapsibleRegionId`, `COLLAPSIBLE_REGION_IDS`, `RegionLayoutState`, `SplitDirection`, `DropZone`, `MoveTarget` (replace with a simpler group-target if needed by the a11y menu), `DragIntent`, `AutoHideEdge`, `PeekMode`, `PanelAction`, `AutoHideEntry`.

**Note**: `region` on `PanelDefinition` is retained only to seed the **default arrangement** placement, not to enforce geometry at runtime.
