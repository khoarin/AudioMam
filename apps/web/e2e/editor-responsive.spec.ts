import { test, expect } from '@playwright/test';

// US3 (SC-007): the dense editor layout stays legible/usable from the tablet floor (~768px) to wide
// desktop — regions reflow/scroll rather than clipping/overflowing.
//
// Requires the API running with the `Editor` feature flag enabled and a valid session.
// Run: pnpm exec playwright install && pnpm e2e
test.describe('editor shell — responsive', () => {
  test('stays legible/usable from ~768px to wide desktop', async ({ page }) => {
    await page.goto('/');

    for (const width of [768, 1024, 1600]) {
      await page.setViewportSize({ width, height: 900 });

      // Core regions remain visible at every bound (they reflow/scroll, not disappear).
      await expect(page.getByRole('toolbar', { name: /transport/i })).toBeVisible();
      await expect(page.getByRole('region', { name: /^timeline$/i })).toBeVisible();
      await expect(page.getByText(/no audio loaded/i)).toBeVisible();

      // No horizontal overflow of the document itself (regions scroll internally instead).
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
});
