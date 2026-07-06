import { test, expect, type Page } from '@playwright/test';

// Sprint 6 surfaces (FR-002/003/004/006/014, SC-001/003/007) under the Sprint 7 persistence model:
// the S6 per-browser reload-persistence was deliberately SUPERSEDED by Workspaces (specs/013
// Clarifications / FR-014) — toolbar customization now persists only inside saved workspace
// snapshots. The S6 surfaces appear only when the `ToolbarCustomization` flag is enabled
// server-side (GET /features); each test skips if the environment has it off.
//
// Requires the API (port 5080) + PostgreSQL behind the Vite proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

async function customizationEnabled(page: Page) {
  return (await page.getByRole('button', { name: /customize toolbar/i }).count()) > 0;
}

async function openCustomize(page: Page) {
  await page.getByRole('button', { name: /customize toolbar/i }).click();
  await expect(page.getByRole('dialog', { name: /customize toolbar/i })).toBeVisible();
}

test.describe('toolbar customization', () => {
  test('add, hide, and reorder buttons; changes reflect immediately (FR-002/003/004)', async ({
    page,
  }) => {
    await signIn(page);
    test.skip(!(await customizationEnabled(page)), 'ToolbarCustomization flag off in this environment');

    const toolbar = page.getByRole('toolbar', { name: /toolbar/i });
    await expect(toolbar.getByRole('button', { name: 'Play' })).toBeVisible();

    await openCustomize(page);
    await page.getByRole('button', { name: /add save/i }).click();
    await page.getByRole('button', { name: /hide play/i }).click();
    await page.getByRole('button', { name: /move stop down/i }).click();
    await page.keyboard.press('Escape');

    await expect(toolbar.getByRole('button', { name: 'Save' })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Play' })).toHaveCount(0);
  });

  test('toolbar changes are session-only; persisting requires saving a workspace (013 FR-014)', async ({
    page,
  }) => {
    await signIn(page);
    test.skip(!(await customizationEnabled(page)), 'ToolbarCustomization flag off in this environment');

    // Unsaved customization does NOT survive a reload (the S6 per-browser persistence is retired).
    await openCustomize(page);
    await page.getByRole('button', { name: /add save/i }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('toolbar').getByRole('button', { name: 'Save' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(page.getByRole('toolbar').getByRole('button', { name: 'Save' })).toHaveCount(0);

    // Saved into a workspace, the customization DOES survive a reload (restored from the snapshot).
    await openCustomize(page);
    await page.getByRole('button', { name: /add save/i }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /workspace:/i }).click();
    await page.getByRole('menuitem', { name: /save workspace as/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: /name/i }).fill(`Toolbar ${Date.now().toString(36)}`);
    await dialog.getByRole('button', { name: /^save$/i }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(page.getByRole('toolbar').getByRole('button', { name: 'Save' })).toBeVisible();
  });

  test('replace a button icon from the built-in set; no upload control (FR-006/SC-003)', async ({
    page,
  }) => {
    await signIn(page);
    test.skip(!(await customizationEnabled(page)), 'ToolbarCustomization flag off in this environment');

    await openCustomize(page);
    await page.getByRole('button', { name: /change play icon/i }).click();
    await expect(page.getByRole('menuitem', { name: 'Star' })).toBeVisible();
    // Icon replacement is from the built-in set only — no custom-image upload.
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Star' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /change play icon/i })).toBeHidden();
  });

  test('reset to default and empty-toolbar recovery (FR-014/SC-007)', async ({ page }) => {
    await signIn(page);
    test.skip(!(await customizationEnabled(page)), 'ToolbarCustomization flag off in this environment');

    await openCustomize(page);
    // Hide every shown button → the toolbar row stays present and the customize affordance reachable.
    for (const name of ['Play', 'Stop', 'Record', 'Select tool', 'Cut tool']) {
      const hide = page.getByRole('button', { name: new RegExp(`hide ${name}`, 'i') });
      if ((await hide.count()) > 0) await hide.click();
    }
    await expect(page.getByText(/no buttons on the toolbar/i)).toBeVisible();

    // Reset restores the default set after confirming.
    await page.getByRole('button', { name: /^reset to default$/i }).click();
    await page.getByRole('button', { name: /^reset to default$/i }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('toolbar').getByRole('button', { name: 'Play' })).toBeVisible();
  });
});
