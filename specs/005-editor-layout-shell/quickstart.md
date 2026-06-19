# Quickstart: Editor Layout Shell (Sprint 3A)

A validation/run guide for the front-end-only editor shell. It proves the feature end-to-end as a
front-end surface: with the `Editor` flag on you land in the immersive editor (all regions present);
with it off you land on the folder view and no editor markup leaks. For region/control/a11y details
see [contracts/editor-shell-ui.md](contracts/editor-shell-ui.md); for the flag see
[contracts/features-flag.md](contracts/features-flag.md); for view models see
[data-model.md](data-model.md).

## Prerequisites

- Repo dependencies installed for the Web app: `pnpm install` in `apps/web`.
- The API running locally (for the real `GET /features`), or rely on **MSW** mocks in unit tests.
- No database, audio fixtures, or migration needed this sprint.

## Toggle the flag

`src/AudioMam.Api/appsettings.json` → `FeatureManagement`:

- `"Editor": true` → editor is the post-login home (immersive).
- `"Editor": false` (default) → folder view is the landing; editor unreachable.

No rebuild required — it is a runtime flag read via `GET /api/features`.

## Run the app

```bash
# back-end (serves GET /api/features)
dotnet run --project src/AudioMam.Api

# front-end
cd apps/web
pnpm dev
```

## Run the tests (test-first)

```bash
cd apps/web
pnpm test           # Vitest + RTL + MSW: region presence/tokens, flag on/off, inert placeholders, theme, keyboard
pnpm test tests/a11y/editor-shell.a11y.test.tsx   # vitest-axe — both themes
pnpm e2e            # Playwright: landing/flag/navigation/inert journey
```

Per Principle VIII, each test is written and seen **failing** before the component that satisfies it.

## Validation scenarios (automated)

| # | Scenario | Expected | Covers |
|---|----------|----------|--------|
| 1 | Flag on → sign in | Lands directly in the immersive editor (Management header + folder side nav not shown); all named regions present | SC-001/SC-009, AS-1 |
| 2 | Inspect waveform + transport | "No audio loaded" placeholder; transport inert; interacting does nothing, no error | SC-003, AS-3 |
| 3 | Flag off → sign in | Lands on folder view; editor unreachable; zero editor markup in the DOM | SC-004/SC-009, AS-4 |
| 4 | Account menu → Folder management | Reaches Management shell (header + folder nav), folder state intact | SC-009/SC-010, AS-2 |
| 5 | Open a menu-bar menu | Reveals placeholder actions (e.g. *Import file…*) that are non-functional | SC-010, AS-6 |
| 6 | Toggle theme | Entire surface switches uniformly (zero stale elements); editor defaults to dark | SC-005, AS(US3)-2 |
| 7 | Keyboard-only nav | Every interactive placeholder reachable with visible focus; axe passes in both themes | SC-006, AS(US3)-1 |
| 8 | Token inspection | Tracks/clips/meters/waveform resolve to Sprint 2 editor-ready tokens, not ad-hoc colors | SC-002/SC-008, AS(US2)-1/2 |

## Manual UI test checklist (Definition of Done)

With `Editor: true`:

1. Sign in → you land **directly** in a **full-screen** editor (no app header / folder side nav). ✅
2. Confirm every region is visible: editor header (menu bar left; language + theme + account icon
   right), transport bar, timeline ruler, a few mock tracks with headers + clip blocks, waveform
   "no audio loaded" placeholder, level meters at rest. ✅
3. Click play/stop/record and a clip → nothing plays/records/edits; no error. ✅
4. Open **File** in the menu bar → see *Import file…* etc. as non-functional placeholders. ✅
5. Open the **account icon** menu → **Sign out** (signs out) and **Folder management** (goes to the
   folder view with its state intact) both work. ✅
6. Toggle **theme** → whole editor switches uniformly; default is dark. Toggle **language** → labels
   switch en/vi; Vietnamese diacritics intact; long mock labels don't break layout. ✅
7. Tab through the surface → every interactive placeholder is reachable with a visible focus ring. ✅
8. Resize from wide desktop down to ~768px → layout stays legible/usable (reflows/scrolls, no clip). ✅

With `Editor: false`:

9. Sign in → you land on the **folder view**; the editor is nowhere reachable and no editor
   placeholders appear. ✅
