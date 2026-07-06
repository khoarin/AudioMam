import { test, expect, type Page } from '@playwright/test';

// Sprint 6 (FR-008/009/010, SC-004/SC-005): the functional main menu bar opens grouped commands, folds in
// the View show/hide menu without regression, shows placeholders disabled, and exposes the Customize
// command. Appears only when the `ToolbarCustomization` flag is on server-side; tests skip when off.
//
// Requires the API (port 5080) + PostgreSQL behind the Vite proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

async function menuBarEnabled(page: Page) {
  return (await page.getByRole('menuitem', { name: 'Tools' }).count()) > 0;
}

test.describe('functional main menu bar', () => {
  test('opens grouped commands; placeholders disabled; Customize opens the dialog (FR-008/010)', async ({
    page,
  }) => {
    await signIn(page);
    test.skip(!(await menuBarEnabled(page)), 'ToolbarCustomization flag off in this environment');

    await page.getByRole('menuitem', { name: 'Tools' }).click();
    await expect(page.getByRole('menuitem', { name: 'Play' })).toBeDisabled();

    await page.getByRole('menuitem', { name: /customize toolbar/i }).click();
    await expect(page.getByRole('dialog', { name: /customize toolbar/i })).toBeVisible();
  });

  test('the folded-in View menu toggles a panel without regression (FR-009/SC-004)', async ({
    page,
  }) => {
    await signIn(page);
    test.skip(!(await menuBarEnabled(page)), 'ToolbarCustomization flag off in this environment');

    await expect(page.getByRole('tab', { name: 'Mixer tab' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'View' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Mixer' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tab', { name: 'Mixer tab' })).toHaveCount(0);
  });
});
