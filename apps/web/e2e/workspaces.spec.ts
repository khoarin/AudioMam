import { test, expect, type Browser, type Page } from '@playwright/test';

// Sprint 7 (013-workspaces) US1 — the roadmap demo test: arrange → save "Mix" → rearrange →
// save "Edit" → switch back → the arrangement restores exactly, without a page reload; switching
// away with unsaved changes raises the Save / Discard / Cancel guard (FR-004/FR-005/SC-001).
//
// Requires the API (with FeatureManagement.Workspaces=true, the dev default) + PostgreSQL behind
// the Vite proxy. Workspace names are suffixed per run so reruns never hit duplicate_name.
// Toolbar capture/restore is covered at unit level (snapshot.test.ts) — the ToolbarCustomization
// flag is off in the dev API config, so e2e exercises panel arrangement + guard + timing.

const run = Date.now().toString(36);
const MIX = `Mix ${run}`;
const EDIT = `Edit ${run}`;

const CREDENTIALS = { username: 'admin', password: process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0' };

/** Authenticate the browser context at the API (the session cookie is shared with the page). */
async function apiLogin(page: Page) {
  const login = await page.request.post('/api/auth/login', { data: CREDENTIALS });
  if (!login.ok()) throw new Error(`API login failed: ${login.status()}`);
}

/** Hermetic per-test server state: delete every workspace and reset the last-active pointer. */
async function purgeWorkspaces(page: Page) {
  const list = (await (await page.request.get('/api/workspaces')).json()) as Array<{ id: string }>;
  for (const workspace of list) await page.request.delete(`/api/workspaces/${workspace.id}`);
  await page.request.put('/api/workspaces/ui-state', {
    data: { activeWorkspaceId: null, activeIsBuiltin: false },
  });
}

/** Sign in hermetically: authenticate + purge BEFORE loading the shell, so the sign-in bootstrap
 *  has nothing to apply and cannot race the test's own arranging (each test owns its state). */
async function signIn(page: Page) {
  await apiLogin(page);
  await purgeWorkspaces(page);
  await page.goto('/');
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

/** Interactive sign-in via the form (used after an explicit sign-out — no purge, state must survive). */
async function uiSignIn(page: Page) {
  await page.getByLabel('Username').fill(CREDENTIALS.username);
  await page.getByLabel('Password').fill(CREDENTIALS.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

function selectorTrigger(page: Page) {
  return page.getByRole('button', { name: /workspace:/i });
}

async function togglePanel(page: Page, panelName: string) {
  await page.getByRole('button', { name: /^view$/i }).click();
  await page.getByRole('menuitemcheckbox', { name: panelName }).click();
  await page.keyboard.press('Escape');
}

async function saveAs(page: Page, name: string) {
  await selectorTrigger(page).click();
  await page.getByRole('menuitem', { name: /save workspace as/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /name/i }).fill(name);
  await dialog.getByRole('button', { name: /^save$/i }).click();
  await expect(dialog).toBeHidden();
}

async function switchTo(page: Page, name: string | RegExp) {
  await selectorTrigger(page).click();
  await page.getByRole('menuitemcheckbox', { name }).click();
}

test.describe('workspaces — save, switch, exact restore (US1)', () => {
  test('roadmap demo: save "Mix" and "Edit", switch back, the arrangement restores exactly', async ({
    page,
  }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    // Arrange distinctly: Mix has Search and Mixer hidden.
    await togglePanel(page, 'Search');
    await togglePanel(page, 'Mixer');
    await expect(page.getByRole('region', { name: 'Search' })).toBeHidden();
    await saveAs(page, MIX);

    // Rearrange: Edit shows everything again.
    await togglePanel(page, 'Search');
    await togglePanel(page, 'Mixer');
    await expect(page.getByRole('region', { name: 'Mixer' })).toBeVisible();
    await saveAs(page, EDIT);

    // Switch back to Mix — exact restore of the captured visibility, no reload.
    const before = Date.now();
    await switchTo(page, MIX);
    await expect(page.getByRole('region', { name: 'Search' })).toBeHidden();
    await expect(page.getByRole('region', { name: 'Mixer' })).toBeHidden();
    await expect(page.getByRole('region', { name: 'Editor' })).toBeVisible();
    const elapsed = Date.now() - before;

    // C1: the View menu can re-show a snapshot-hidden panel on the FIRST click.
    await togglePanel(page, 'Mixer');
    await expect(page.getByRole('region', { name: 'Mixer' })).toBeVisible();

    // SC-004 soft budget: record the switch duration; hard-fail only on gross regression (> 5 s).
    console.info(`workspace switch applied in ${elapsed} ms (budget 2000 ms)`);
    expect(elapsed).toBeLessThan(5000);
  });

  test('switching away with unsaved changes raises the Save / Discard / Cancel guard', async ({
    page,
  }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    const guardMix = `Guard ${run}`;
    await saveAs(page, guardMix); // a named workspace to return to

    // Unsaved change on the active workspace, then try to switch away.
    await togglePanel(page, 'Clipbin');
    await switchTo(page, /default/i);

    const guard = page.getByRole('alertdialog');
    await expect(guard).toBeVisible();

    // Cancel stays on the modified arrangement.
    await guard.getByRole('button', { name: /cancel/i }).click();
    await expect(page.getByRole('region', { name: 'Clipbin' })).toBeHidden();

    // Discard switches without saving. Clipbin sits in a BACKGROUND tab of the default
    // arrangement — dockview renders only the active tab's content, so presence in the layout is
    // asserted via its tab, not its panel body.
    const clipbinTab = page.locator('.dv-tab', { hasText: 'Clipbin' });
    await switchTo(page, /default/i);
    await page.getByRole('alertdialog').getByRole('button', { name: /discard/i }).click();
    await expect(clipbinTab).toBeVisible(); // built-in default has every panel

    // Returning to the named workspace shows its last-saved state (Clipbin still in the layout).
    await switchTo(page, guardMix);
    await expect(clipbinTab).toBeVisible();
  });
});

test.describe('workspaces — last-active restore across reload, sign-in and devices (US2)', () => {
  test('reload re-applies the active workspace\'s saved snapshot; unsaved tweaks are gone, no prompt', async ({
    page,
  }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    const name = `Reload ${run}`;
    await togglePanel(page, 'Search'); // saved state: Search hidden
    await saveAs(page, name);
    await togglePanel(page, 'Search'); // unsaved tweak: Search visible again

    await page.reload();
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();

    // The saved snapshot re-applies (Search hidden); the unsaved tweak did not survive; no prompt.
    await expect(selectorTrigger(page)).toContainText(name);
    await expect(page.getByRole('region', { name: 'Search' })).toBeHidden();
    await expect(page.getByRole('alertdialog')).toBeHidden();
  });

  test('sign out and back in restores the last active workspace (FR-007/SC-002)', async ({ page }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    const name = `Session ${run}`;
    await togglePanel(page, 'Mixer');
    await saveAs(page, name);

    // Sign out via the account menu, then sign back in through the form (state must survive).
    await page.getByRole('button', { name: /account/i }).click();
    await page.getByRole('menuitem', { name: /sign out|log out/i }).click();
    await uiSignIn(page);

    await expect(selectorTrigger(page)).toContainText(name);
    await expect(page.getByRole('region', { name: 'Mixer' })).toBeHidden();
  });

  test('a second browser applies the same last-active workspace (SC-003, cross-device)', async ({
    page,
    browser,
  }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    const name = `Device ${run}`;
    await togglePanel(page, 'Clipbin');
    await saveAs(page, name);

    // A fresh browser context = another device: same account, no shared storage.
    const other = await newDevice(browser);
    await expect(other.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(selectorTrigger(other)).toContainText(name);
    await expect(other.getByRole('region', { name: 'Clipbin' })).toBeHidden();
    await other.context().close();
  });
});

async function newDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await apiLogin(page); // NO purge — the other device must see the first context's state
  await page.goto('/');
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
  return page;
}

test.describe('workspaces — manage: rename, set default, delete-active fallback (US3)', () => {
  test('rename → set default → delete the active workspace → the designated default applies', async ({
    page,
  }) => {
    await signIn(page);
    await expect(selectorTrigger(page)).toBeVisible();

    const keep = `Keep ${run}`;
    const doomed = `Doomed ${run}`;
    await togglePanel(page, 'Search'); // "keep" arrangement: Search hidden
    await saveAs(page, keep);
    await togglePanel(page, 'Search');
    await saveAs(page, doomed); // active

    // Manage: rename "Keep", make it the default, then delete the ACTIVE workspace.
    await selectorTrigger(page).click();
    await page.getByRole('menuitem', { name: /manage workspaces/i }).click();
    const manage = page.getByRole('dialog', { name: /manage workspaces/i });

    const renamed = `${keep} ✔`;
    await manage.getByRole('button', { name: `Rename ${keep}` }).click();
    const rename = page.getByRole('dialog', { name: /rename workspace/i });
    await rename.getByRole('textbox', { name: /name/i }).fill(renamed);
    await rename.getByRole('button', { name: /^rename$/i }).click();
    await expect(manage.getByText(renamed)).toBeVisible();

    await manage.getByRole('button', { name: `Set ${renamed} as default` }).click();
    await manage.getByRole('button', { name: `Delete ${doomed}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^delete$/i }).click();

    // Unified fallback chain: the active workspace is gone → the designated default applies.
    await expect(manage.getByText(doomed)).toBeHidden();
    await page.keyboard.press('Escape'); // close the manage dialog
    await expect(selectorTrigger(page)).toContainText(renamed);
    await expect(page.getByRole('region', { name: 'Search' })).toBeHidden(); // its arrangement

    // The built-in default row offers no rename/delete/set-default.
    await selectorTrigger(page).click();
    await page.getByRole('menuitem', { name: /manage workspaces/i }).click();
    await expect(page.getByRole('button', { name: /rename default/i })).toBeHidden();
    await expect(page.getByRole('button', { name: /delete default/i })).toBeHidden();
  });
});
