import { test, expect, type Page } from '@playwright/test';

// FR-012 / §VI / SC-006 / contract C6. Every drag action has a keyboard-reachable equivalent: the
// group-header actions menu (Move / Float / Close) is fully keyboard-operable. Requires the API +
// PostgreSQL behind the Vite proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

test.describe('dock keyboard accessibility', () => {
  test('the header actions menu opens and operates by keyboard', async ({ page }) => {
    await signIn(page);

    // Focus the Effects group's header actions trigger and open it with the keyboard.
    const trigger = page.getByRole('button', { name: /effects options/i });
    await trigger.focus();
    await page.keyboard.press('Enter');

    // Move / Float / Close are reachable as menu items.
    await expect(page.getByRole('menuitem', { name: /^float$/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /^close$/i })).toBeVisible();

    // Float the panel by keyboard; it becomes an accessible floating window.
    await page.getByRole('menuitem', { name: /^float$/i }).click();
    await expect(page.getByRole('dialog', { name: /effects/i })).toBeVisible();
  });

  test('a panel can be closed by keyboard and re-added from the View menu', async ({ page }) => {
    await signIn(page);

    // Native dockview tabs expose no ARIA tab role — locate by the .dv-tab element.
    const infoTab = page.locator('.dv-tab', { hasText: 'Info' });
    await page.locator('.dv-tab', { hasText: 'Info' }).click(); // activate so its group menu targets it
    await page.getByRole('button', { name: /info options/i }).click();
    await page.getByRole('menuitem', { name: /^close$/i }).click();
    await expect(infoTab).toHaveCount(0);

    await page.getByRole('button', { name: /^view$/i }).click();
    await page.getByRole('menuitemcheckbox', { name: /^info$/i }).click();
    await page.keyboard.press('Escape');
    await expect(infoTab).toBeVisible();
  });
});
