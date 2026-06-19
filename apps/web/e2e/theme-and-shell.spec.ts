import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// US3: the app-shell reference screen composes from shared components, themes uniformly, passes an
// axe audit in BOTH themes (SC-004), and stays usable from tablet (~768px) to wide desktop (FR-016).
//
// Requires the demonstration surface flag and Playwright browsers:
//   VITE_FEATURE_UI_SHOWCASE=true pnpm dev   (in one terminal)
//   pnpm exec playwright install && pnpm e2e

test.describe('reference screen', () => {
  // Audit against WCAG 2.1 A/AA — the bar FR-008/SC-004 set (contrast, names, roles). Best-practice
  // heuristics (e.g. the "region"/landmark rule) are out of that scope and not asserted here.
  const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

  test('passes a WCAG 2.1 AA axe audit in light and dark', async ({ page }) => {
    await page.goto('/');

    const light = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
    expect(light.violations).toEqual([]);

    await page.getByRole('button', { name: /theme/i }).first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const dark = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
    expect(dark.violations).toEqual([]);
  });

  test('stays legible/usable from tablet to wide desktop (FR-016)', async ({ page }) => {
    await page.goto('/');
    for (const width of [768, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('header').first()).toBeVisible();
      await expect(page.getByRole('button', { name: /theme/i }).first()).toBeVisible();
    }
  });
});
