# Contract: Editor app-shell UI

The front-end UI contract for the Editor app shell — the regions it guarantees, their states, which
controls are functional vs inert, and the accessibility/theming behavior every region must satisfy.
This is the source of truth the RTL/axe/Playwright tests assert against.

## Shells & landing

| Condition | Rendered shell | Chrome |
|-----------|----------------|--------|
| `Editor` flag **on** (default home) | **Editor app shell** (immersive, full-screen) | own header + transport; Management header + folder side nav **not shown** |
| `Editor` flag **off** (fallback) | **Management app shell** (folder view) | existing header + folder side nav; **no editor markup anywhere** |
| Account menu → **Folder management** | **Management app shell** | switches from editor to folder view; folder state intact |

## Region contract (FR-001)

Every region MUST be present when the editor is the home, composed only from shared components/tokens
(FR-004), and structured for in-place population later (FR-012):

1. **Editor header** — left: **menu bar**; right: **change-language**, **change-theme**, **user/account
   icon**.
2. **Toolbar / transport bar** — play, stop, record (+ related) as **inert placeholders**.
3. **Timeline ruler** — horizontal time ruler (static).
4. **Track-lane area** — a few **mock tracks**, each with a **track header** and sample **clip blocks**.
5. **Waveform-canvas region** — clear **"no audio loaded"** placeholder.
6. **Level meters** — **at rest**.

## Control behavior (FR-005)

| Control | This sprint | Notes |
|---------|-------------|-------|
| Menu-bar items (File ▸ *Import file…*, etc.) | **Inert** | menu opens; items visibly non-functional (disabled / no-op), no error |
| Transport (play/stop/record) | **Inert** | no audio/record; disabled or clearly inert; no error |
| Track header state chips (arm/solo/mute/record) | **Inert** | purely visual palette |
| Clip blocks | **Inert** | visual only; one sample shown selected to exercise the palette |
| **Change-language** | **Functional** | reuses Management behavior (en/vi) |
| **Change-theme** | **Functional** | reuses Management behavior; editor defaults to **dark** |
| **Account icon → Sign out** | **Functional** | reuses existing logout |
| **Account icon → Folder management** | **Functional** | navigates to Management app shell (folder view) |

Activating any **inert** control MUST NOT trigger audio, recording, editing, import, persistence, or
errors (SC-003).

## States

- **Mock/populated** (only data state this sprint): mock tracks + clips + meters at rest + waveform
  placeholder — the *populated* layout is previewable (FR-002).
- **Region-empty**: any region with nothing real to show uses a clear placeholder — never blank,
  broken, or error-looking (Edge Cases).

## Accessibility (FR-008 / SC-006)

- Header / toolbar / timeline / track area / meters expose appropriate **landmark roles + labels**;
  menu bar and account menu follow the menu/menubar a11y pattern (roving focus, `aria-expanded`).
- **100% of interactive placeholders** are keyboard-reachable with a **visible focus** indicator.
- Passes an **axe-style audit in both themes**.
- Transitions respect **`prefers-reduced-motion`**.

## Theming (FR-006 / FR-007 / SC-005 / SC-008)

- Editor **defaults to dark**; toggling theme updates the **entire surface uniformly** (zero stale
  elements) via the existing `data-theme` mechanism + semantic tokens.
- Surfaces, track/clip palette, and waveform/meter colors resolve to the **Sprint 2 editor-ready
  tokens** (`--editor-surface-*`, `--track`, `--clip`/`--clip-selected`, `--state-*`, `--waveform`,
  `--meter-low/mid/high`, `--playhead`) — **no new ad-hoc colors**.

## Responsiveness (FR-009 / SC-007)

- Legible and usable from **~768px** (tablet floor) to **wide desktop**; the dense layout
  reflows/scrolls rather than clipping/overflowing.

## i18n / Unicode (FR-010)

- All labels via `editor.*` keys in **en + vi**; Vietnamese diacritics and over-long mock labels
  render without corruption or layout break (truncate/wrap per shared-component rules).
