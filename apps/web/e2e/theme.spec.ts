import { test, expect } from '@playwright/test';

// US1 independent test: the light/dark toggle applies uniformly and persists with no flash (FR-003/
// FR-004/FR-005, SC-001/SC-002). Needs only the dev server (no API). Run:
//   pnpm exec playwright install && pnpm e2e

test('toggling the theme flips <html data-theme> and persists across reload', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');

  // Start from a known light theme (first visit, OS-light default in CI).
  await page.evaluate(() => localStorage.removeItem('audiomam-theme'));
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  // Toggle → dark, applied uniformly via the single attribute (.first(): robust if the showcase
  // surface — which has its own toggle — is enabled).
  await page.getByRole('button', { name: /theme/i }).first().click();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  // Persists across reload, and is applied on first paint (no flash) by the inline pre-paint script.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('a saved dark preference paints dark on first load (no flash)', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() =>
    localStorage.setItem('audiomam-theme', JSON.stringify({ state: { preference: 'dark' }, version: 0 })),
  );
  await page.reload();
  // The inline script in <head> sets data-theme before the bundle runs, so it is dark immediately.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
