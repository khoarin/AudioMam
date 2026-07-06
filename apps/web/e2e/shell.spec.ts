import { test, expect, type Page } from '@playwright/test';

// US1/US2 (SC-001/SC-002/SC-008/FR-012): after sign-in the user lands on the single workspace shell
// with both header tiers, the four dock regions and the status bar; the retired /folders route
// redirects to the shell; with the Editor flag on the center shows the (visual) mock editor content.
//
// Requires the API (port 5080) + PostgreSQL behind the Vite proxy, and FeatureManagement.Editor=true
// (the dev default) for the editor-panel assertion. Run: pnpm exec playwright install && pnpm e2e
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
}

test.describe('workspace shell', () => {
  test('lands on the shell with both header tiers, four regions and the status bar', async ({
    page,
  }) => {
    await signIn(page);

    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('toolbar', { name: /toolbar/i })).toBeVisible();
    // The dock area is now hosted by Dockview; each region's panel renders as a labelled landmark.
    // Assert one representative panel per region (left/center/right/bottom).
    for (const name of ['Folders', 'Editor', 'Effects', 'Mixer']) {
      await expect(page.getByRole('region', { name })).toBeVisible();
    }
    await expect(page.getByRole('contentinfo', { name: /status bar/i })).toBeVisible();
  });

  test('the retired /folders route redirects to the shell', async ({ page }) => {
    await signIn(page);
    await page.goto('/folders');
    await expect(page.getByRole('main', { name: /workspace/i })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('with the Editor flag on, the center shows the mock editor content', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('toolbar', { name: /transport/i })).toBeVisible();
    await expect(page.getByText(/no audio loaded/i)).toBeVisible();
  });
});
