import { test, expect, type Page } from '@playwright/test';

// View-menu show/hide over the NATIVE dock (012 FR-009/FR-013, 013 C1): the menu lists EVERY panel
// including the Editor (no pinning since 012), toggling a panel off closes it natively, re-showing
// restores it at its default placement, and — with no saved workspace — a reload returns to the
// built-in default arrangement (arranged-layout persistence is the Workspaces feature, covered in
// e2e/workspaces.spec.ts). Native dockview tabs carry no ARIA tab role; presence in the layout is
// asserted via the `.dv-tab` element.
//
// Requires the API (port 5080) + PostgreSQL behind the Vite proxy. Run:
//   pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

async function openViewMenu(page: Page) {
  await page.getByRole('button', { name: /^view$/i }).click();
}

function dockTab(page: Page, name: string) {
  return page.locator('.dv-tab', { hasText: name });
}

test.describe('panel show / hide via the View menu', () => {
  test('the View menu lists every panel including the Editor (012 FR-013)', async ({ page }) => {
    await signIn(page);
    await openViewMenu(page);

    for (const name of ['Folders', 'Search', 'Clipbin', 'Editor', 'Effects', 'Info', 'Segment', 'Mixer']) {
      await expect(page.getByRole('menuitemcheckbox', { name })).toBeVisible();
    }
  });

  test('hiding a panel removes its tab; re-showing restores it (FR-005/FR-006)', async ({ page }) => {
    await signIn(page);

    // The mixer panel starts present as a native tab in the bottom group.
    await expect(dockTab(page, 'Mixer')).toBeVisible();

    // Hide it → the panel closes natively. (Close the menu after toggling so page content is
    // not aria-hidden behind the open popup.)
    await openViewMenu(page);
    await page.getByRole('menuitemcheckbox', { name: 'Mixer' }).click();
    await page.keyboard.press('Escape');
    await expect(dockTab(page, 'Mixer')).toHaveCount(0);

    // Re-show it → its tab returns at its default placement.
    await openViewMenu(page);
    await page.getByRole('menuitemcheckbox', { name: 'Mixer' }).click();
    await page.keyboard.press('Escape');
    await expect(dockTab(page, 'Mixer')).toBeVisible();
  });

  test('with no saved workspace, a full reload returns the built-in default arrangement', async ({
    page,
  }) => {
    await signIn(page);

    await expect(dockTab(page, 'Search')).toBeVisible();
    await openViewMenu(page);
    await page.getByRole('menuitemcheckbox', { name: 'Search' }).click();
    await page.keyboard.press('Escape');
    await expect(dockTab(page, 'Search')).toHaveCount(0);

    // Unsaved layout changes never survive a reload (013 FR-005); with no last-active workspace
    // the built-in default (all panels) applies.
    await page.reload();
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(dockTab(page, 'Search')).toBeVisible();
  });
});
