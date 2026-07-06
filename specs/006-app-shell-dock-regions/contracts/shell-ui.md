# UI Contract: Workspace Shell (Sprint 2)

This is the **front-end UI contract** for the workspace shell — the observable structure, states, and
behaviors that tests assert against (RTL/Playwright, user-centric per §IX). It is not an HTTP API.

## 1. Structure (FR-001, FR-003)

The shell renders, top to bottom, in a single `h-screen` column:

1. **App bar** (`<header>` tier 1) — see §3.
2. **Toolbar row** (tier 2) — a command surface of **inert** placeholder controls.
3. **Main area** (`<main>`) — four named dock regions arranged per the mockup:
   - **left** — navigation rail (Folder tree, Search, Clipbin placeholders)
   - **center** — Editor panel
   - **right** — inspector tab strip (Effects / Info / Segment placeholders)
   - **bottom** — Mixer band placeholder
4. **Status bar** (`<footer>`) — see §4.

**Accessibility (FR-010, SC-006):** each region is a landmark with an i18n `aria-label`
(`shell.region.*`); all interactive header/toolbar controls are keyboard-reachable with visible
focus; inert placeholders are focusable + announced but no-op (reuse `InertControl`).

## 2. Panels & placeholders (FR-004, FR-005, FR-014)

- The set of panels and their default regions is the **`panelRegistry`** (see
  [../data-model.md](../data-model.md)). Tests assert each registered panel appears as a titled
  placeholder in its mapped region.
- Each placeholder shows a recognizable **title** (i18n `shell.panel.*`) and a neutral **"not yet
  available"** body (`shell.placeholder.notAvailable`); it exposes **no working data or controls**.
- **File browser** is NOT a separate placeholder (FR-014).
- Right-side Effects / Info / Segment render as a **presentational tab strip** (no drag/regroup — S4).

## 3. App bar contract (FR-002, FR-016)

| Element | Contract |
|---|---|
| Brand identity | Visible app name/mark |
| Menu labels | `menubar` with Tệp / Sửa / Hiển thị / Hiệu ứng — present & labeled, **inert** (S6) |
| Document title | **Static sample title** (FR-016); MUST NOT imply a real open document |
| Workspace selector | Present, labeled, **inert** (S7) |
| Notifications | Present, labeled, **inert** |
| Theme toggle | **Functional** — toggles light/dark across the whole shell (FR-007) |
| Account menu | Account control → menu containing a **functional Sign out** (no Folder-management item) |

## 4. Status bar contract (FR-006)

A footer with labeled, **static/sample** slots mirroring the mockup: save state, selection summary,
dock status, and a format/sample-rate readout (e.g. "48 kHz"). No live wiring this sprint; the slots
reserve the place for later live status. Restyles with the theme (US4 scenario 2).

## 5. Editor panel + feature flag (FR-015)

Reads the existing flag via `useFeatureFlag('Editor')` (server state, `GET /features`):

| Flag state | Center Editor panel renders |
|---|---|
| off / pending | `PanelPlaceholder` (title + "not yet available"); **zero** editor mock markup |
| on | The `005` static mock content (mock tracks/clips, meters at rest, placeholder waveform, inert transport) — **visual only**, no audio/playback/edit |

## 6. Theme (FR-007, SC-003)

Toggling the theme restyles **every** part of the shell — app bar, toolbar, all regions, all
placeholders, status bar — with **zero** unstyled/stale elements. Chrome uses base semantic tokens;
the Editor panel (flag on) uses editor-ready tokens. First-load theme follows the established S1
behavior (OS preference until an explicit choice is remembered).

## 7. Responsive (FR-011, SC-008)

- **≥1024px**: both header tiers + all four regions visible without scrolling.
- **<1024px**: the shell **scrolls** (min-width container); no reflow/re-dock; no region content
  clipped or overlapped illegibly.

## 8. Routing (FR-012, §XVI)

| Route | Behavior |
|---|---|
| `/` (index, under `ProtectedLayout`) | The workspace shell (the only authenticated surface) |
| `/folders` | **Redirects to `/`** (route retired; bookmarks stay graceful) |
| `/sign-in` | Unchanged (public) |
| `*` | Unchanged 404 catch-all |

Unauthenticated access to `/` still redirects to `/sign-in` (auth guard unchanged).

## 9. Out of scope (FR-009) — MUST NOT be present this sprint

Panel resize/show-hide, tab **regrouping**/drag-to-dock, floating/auto-hide, toolbar/menu
customization, and layout/workspace save-restore. Their controls' deeper behaviors are placeholders.
