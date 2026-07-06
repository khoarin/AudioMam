import { test, expect, type Page } from '@playwright/test';

// US1 / FR-001 / FR-002 / contract C1+C3. The dock is native Dockview: panels render in native tab
// groups, tabs reorder, and a tab can be dragged into another group / split — with NO custom guard
// vetoing a legal drop. Requires the API (port 5080) + PostgreSQL behind the Vite proxy.
// Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

/** A native dockview tab (dockview 6.x emits no ARIA tab role — locate by its .dv-tab element). */
function dockTab(page: Page, name: string) {
  return page.locator('.dv-tab', { hasText: name });
}

test.describe('native dock drag-and-drop', () => {
  test('panels render in native tab groups', async ({ page }) => {
    await signIn(page);
    // Every registry panel is a native Dockview tab.
    for (const name of ['Folders', 'Search', 'Clipbin', 'Editor', 'Effects', 'Info', 'Segment', 'Mixer']) {
      await expect(dockTab(page, name)).toBeVisible();
    }
  });

  test('a tab can be dragged into another group (native, no veto)', async ({ page }) => {
    await signIn(page);
    // Move a left-rail tab into the right inspector group; it should remain present afterwards.
    await dockTab(page, 'Clipbin').dragTo(dockTab(page, 'Effects'));
    await expect(dockTab(page, 'Clipbin')).toBeVisible();
    // The dragged tab becomes the active tab of its new group — its content is on screen.
    await expect(page.getByRole('region', { name: /clipbin/i })).toBeVisible();
  });
});
