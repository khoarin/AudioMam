import { test, expect } from '@playwright/test';

// US1 independent test: sign in, run the sample operation, see a valid result.
test('authenticated sample operation returns a result', async ({ page }) => {
  await page.goto('/');

  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill('ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await page.getByRole('button', { name: 'Run sample operation' }).click();

  await expect(page.getByText(/Result/)).toBeVisible();
});
