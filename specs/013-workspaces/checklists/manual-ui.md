# Manual UI Test Checklist: Workspaces — Save & Restore the Whole Layout

**Purpose**: Let a user validate the feature in the real UI (constitution Development Workflow — manual UI checklist).
**Setup**: API + PostgreSQL running (migrations through `V3__workspaces.sql`), `FeatureManagement:Workspaces = true`, signed in. See [quickstart.md](../quickstart.md) for commands.
**Created**: 2026-07-05 · **Feature**: [spec.md](../spec.md)

## US1 — Save & switch (roadmap demo test)

- [ ] Arrange the shell distinctly: drag a panel to another group, float one panel, hide another via the View menu, and (with the ToolbarCustomization flag on) customize the toolbar.
- [ ] Workspace selector (app bar) → **Save workspace as…** → name it `Mix` → Save. The selector now reads "Mix".
- [ ] Rearrange everything, then **Save workspace as…** → `Edit`.
- [ ] Switch back to `Mix`: every detail returns exactly — placement, sizes, tabs + active tab, floating position/size, hidden panels, toolbar — within ~2 s, without a page reload. The theme does NOT change.
- [ ] Open the View menu: its checkmarks match the restored layout, and re-showing a snapshot-hidden panel works on the first click.
- [ ] Save as with a Vietnamese name (`Phát sóng`): accepted and displayed correctly.
- [ ] Save as with an existing name (case-only difference, e.g. `mix`): a clear inline error, nothing saved.
- [ ] Save as with an empty or 61+ character name: a clear inline error.

## US1 — Unsaved-changes guard

- [ ] With `Mix` active, move any panel, then switch to `Edit`: a **Save / Discard / Cancel** dialog appears (keyboard-operable, focus-trapped).
- [ ] **Cancel** stays on the modified `Mix`.
- [ ] **Discard** opens `Edit`; re-selecting `Mix` shows its last-saved state (the change was not written).
- [ ] **Save** updates `Mix` then switches; returning shows the saved change.
- [ ] With no modifications, switching shows no dialog.
- [ ] While the **built-in Default** is active and modified, the guard's **Save** opens **Save as…** instead (the built-in cannot be overwritten).

## US2 — Last-active restore

- [ ] Reload (F5) mid-session: the active workspace's saved snapshot re-applies; unsaved tweaks are gone; no prompt.
- [ ] Sign out → sign in: the shell opens with the last active workspace applied and shown in the selector.
- [ ] Sign in from a second browser: the same workspace list appears and the last active workspace is applied there.
- [ ] Fresh user state (no workspaces): the built-in default arrangement loads; the selector reads "Default".

## US3 — Manage

- [ ] Selector → **Manage workspaces…**: all workspaces listed; the built-in Default row shows a badge and offers NO rename/delete/set-default.
- [ ] **Rename** keeps the arrangement; a duplicate target name shows an inline error.
- [ ] **Set as default** moves the single default badge.
- [ ] **Delete** asks for confirmation; the row disappears; other workspaces are unaffected.
- [ ] Delete the **active** workspace: the designated default applies (its arrangement + selector name); with no designated default, the built-in default applies.
- [ ] Sign out/in with no last-active (e.g. after deleting it from another session): the designated default applies.

## Cross-cutting

- [ ] Toolbar supersession: on the built-in default, hide a toolbar icon and reload WITHOUT saving — the icon returns (per-browser persistence is retired); saved into a workspace, it survives the reload.
- [ ] Failure paths: stop the API, then try to save/switch/delete — a toast appears and the on-screen arrangement is untouched.
- [ ] Stale snapshot (via API, set a workspace snapshot to `{"version":99}`): switching to it lands on a usable arrangement (designated default → built-in) with an explanatory toast — never a broken/empty shell.
- [ ] Feature flag off (`Workspaces=false`): the selector renders as the inert pre-013 chip; `/api/workspaces*` return 404; nothing else regresses.
- [ ] Switch the app language to Tiếng Việt: all workspace menus/dialogs/toasts are translated.
