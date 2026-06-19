import { test, expect } from '@playwright/test';

// US1 (SC-001/SC-004/SC-009): with the Editor flag ON the user lands directly in the immersive editor
// (all regions present); the account menu navigates out to the folder view; with the flag OFF login
// lands on the folder view and the editor is unreachable; transport controls are inert.
//
// Requires the API running with the `Editor` feature flag enabled (appsettings FeatureManagement.Editor=true)
// and a valid session. Run: pnpm exec playwright install && pnpm e2e
test.describe('editor shell (flag on)', () => {
  test('lands directly in the immersive editor with every named region', async ({ page }) => {
    await page.goto('/');

    // Editor app-shell header (menu bar) + transport + timeline + waveform placeholder + meters.
    await expect(page.getByRole('menubar', { name: /editor menu bar/i })).toBeVisible();
    await expect(page.getByRole('toolbar', { name: /transport/i })).toBeVisible();
    await expect(page.getByRole('img', { name: /timeline ruler/i })).toBeVisible();
    await expect(page.getByRole('region', { name: /^timeline$/i })).toBeVisible();
    await expect(page.getByText(/no audio loaded/i)).toBeVisible();
    await expect(page.getByRole('region', { name: /level meters/i })).toBeVisible();

    // The Management header + folder side nav are NOT shown while immersive.
    await expect(page.getByRole('navigation', { name: /primary navigation/i })).toHaveCount(0);
  });

  test('transport controls are visibly non-functional', async ({ page }) => {
    await page.goto('/');
    const play = page.getByRole('button', { name: /play/i });
    await expect(play).toHaveAttribute('aria-disabled', 'true');
    await play.click(); // no error, nothing happens
    await expect(page.getByRole('toolbar', { name: /transport/i })).toBeVisible();
  });

  test('the account menu navigates out to the folder view', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /account menu/i }).click();
    await page.getByRole('menuitem', { name: /folder management/i }).click();

    // Now in the Management app shell (folder view).
    await expect(page.getByRole('heading', { name: /folders/i })).toBeVisible();
    await expect(page.getByRole('menubar', { name: /editor menu bar/i })).toHaveCount(0);
  });
});
