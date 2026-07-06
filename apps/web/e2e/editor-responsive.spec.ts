import { test, expect, type Page } from '@playwright/test';

// US1 (FR-011/SC-008): at ≥1024px the four-region shell fits without horizontal scroll; below 1024px
// the shell scrolls (min-width container) rather than reflowing or re-docking.
//
// Requires the API (port 5080) + PostgreSQL behind the Vite proxy. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

test.describe('workspace shell — responsive (FR-011)', () => {
  test('≥1024px fits without horizontal scroll', async ({ page }) => {
    await signIn(page);
    for (const width of [1024, 1440, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    }
  });

  test('below 1024px the shell scrolls rather than reflowing', async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 800, height: 900 });
    expect(await horizontalOverflow(page)).toBeGreaterThan(0);
    // The frame stays coherent — the rails remain present (reachable by scrolling), not removed/
    // reflowed. The left rail surfaces as its native dockview tab group (no ARIA tab role in
    // dockview 6.x — locate by the .dv-tab element).
    await expect(page.locator('.dv-tab', { hasText: 'Folders' })).toBeVisible();
  });
});
