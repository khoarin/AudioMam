import { test, expect, type Page } from '@playwright/test';

// US3 / FR-006 / FR-007 / FR-008 / FR-009 / contract C4+C5. The dock follows the app light/dark theme,
// the View menu shows/hides panels and resets the layout, and a full reload returns to the default
// arrangement (in-memory only — persistence is deferred). Requires the API + PostgreSQL behind the Vite
// proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

test.describe('dock theme + recoverable layout', () => {
  test('the dock follows the app light/dark theme', async ({ page }) => {
    await signIn(page);
    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    await page.getByRole('button', { name: /theme|dark mode|light mode/i }).first().click();
    await expect(html).not.toHaveAttribute('data-theme', before ?? '');
    // The dock host re-themes (still visible, no crash); its --dv vars are token-mapped.
    await expect(page.getByRole('region', { name: /editor/i })).toBeVisible();
  });

  test('View menu hides/re-shows a panel and resets the layout', async ({ page }) => {
    // Native dockview tabs expose no ARIA tab role — locate by the .dv-tab element.
    const mixerTab = page.locator('.dv-tab', { hasText: 'Mixer' });
    await signIn(page);
    await page.getByRole('button', { name: /^view$/i }).click();
    await page.getByRole('menuitemcheckbox', { name: /mixer/i }).click();
    await page.keyboard.press('Escape');
    await expect(mixerTab).toHaveCount(0);

    // Reset layout restores the default arrangement.
    await page.getByRole('button', { name: /^view$/i }).click();
    await page.getByRole('menuitem', { name: /reset layout/i }).click();
    await expect(mixerTab).toBeVisible();
  });

  test('with no saved workspace, a full reload returns the built-in default arrangement', async ({
    page,
  }) => {
    // Unsaved layout changes never survive a reload (013 FR-005). Cross-reload restoration of an
    // ARRANGED layout is the Workspaces feature (e2e/workspaces.spec.ts); with nothing saved, the
    // built-in default applies.
    const clipbinTab = page.locator('.dv-tab', { hasText: 'Clipbin' });
    await signIn(page);
    await page.getByRole('button', { name: /^view$/i }).click();
    await page.getByRole('menuitemcheckbox', { name: /clipbin/i }).click();
    await page.keyboard.press('Escape');
    await expect(clipbinTab).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(clipbinTab).toBeVisible();
  });
});
