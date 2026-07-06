import { test, expect, type Page } from '@playwright/test';

// US2 / FR-004 / contract C2. Native floating groups: a panel can be floated via the group-header
// actions menu and re-docked, using Dockview's built-in feature (no custom rail/overlay). The floating
// window exposes a window role + accessible name (FR-012). Requires the API + PostgreSQL behind the Vite
// proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

test.describe('native floating groups', () => {
  test('float a panel via the header menu, then re-dock it', async ({ page }) => {
    await signIn(page);

    // Activate the Effects group, then open its header actions menu and float it. (Native dockview
    // tabs expose no ARIA tab role — locate by the .dv-tab element.)
    await page.locator('.dv-tab', { hasText: 'Effects' }).click();
    await page.getByRole('button', { name: /effects options/i }).click();
    await page.getByRole('menuitem', { name: /^float$/i }).click();

    // The floating window is announced as a dialog with the panel's name (FR-012).
    const floating = page.getByRole('dialog', { name: /effects/i });
    await expect(floating).toBeVisible();

    // Re-dock via the same menu, fully by keyboard (the FR-012 path): the floating header owns
    // pointer-drag and overlays the popup for pointer clicks, so open with Enter and select
    // "Re-dock" via the menu's typeahead.
    const floatingTrigger = page.getByRole('button', { name: /effects options/i });
    await floatingTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: /re-dock/i })).toBeAttached();
    await page.keyboard.type('re');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: /effects/i })).toHaveCount(0);
    await expect(page.getByRole('region', { name: /effects/i })).toBeVisible();
  });
});
