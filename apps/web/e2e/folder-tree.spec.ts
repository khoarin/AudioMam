import { test, expect } from '@playwright/test';

// Sprint 3 independent test (US1–US3): manage folders on the Web and confirm the tree is correct
// after a reload. Requires the API (port 5080) + PostgreSQL running behind the Vite proxy.
async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill('ChangeMe!Sprint0');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Folders' })).toBeVisible();
}

test('create → rename → delete → reload keeps the tree correct', async ({ page }) => {
  const original = `E2E ${Date.now()}`;
  const renamed = `${original} renamed`;
  await signIn(page);

  // Create a root folder.
  await page.getByRole('button', { name: /New folder/ }).click();
  const createDialog = page.getByRole('dialog');
  await createDialog.getByLabel('Folder name').fill(original);
  await createDialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: new RegExp(original) })).toBeVisible();

  // Reload → it persisted.
  await page.reload();
  await expect(page.getByRole('treeitem', { name: new RegExp(original) })).toBeVisible();

  // Rename via the node actions menu.
  await page.getByRole('button', { name: `Folder actions for ${original}` }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const renameDialog = page.getByRole('dialog');
  await renameDialog.getByLabel('Folder name').fill(renamed);
  await renameDialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: new RegExp(renamed) })).toBeVisible();

  // Delete (with confirmation).
  await page.getByRole('button', { name: `Folder actions for ${renamed}` }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const deleteDialog = page.getByRole('dialog');
  await expect(deleteDialog.getByText(/will be removed/i)).toBeVisible();
  await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: new RegExp(renamed) })).toHaveCount(0);

  // Reload → still gone (durable soft-delete).
  await page.reload();
  await expect(page.getByRole('treeitem', { name: new RegExp(renamed) })).toHaveCount(0);
});

test('create a child, expand the parent, and open it to see contents', async ({ page }) => {
  const stamp = Date.now();
  const parent = `Parent-${stamp}`;
  const child = `Kid-${stamp}`; // distinct prefix so /Parent-.../ never matches the child
  await signIn(page);

  await page.getByRole('button', { name: /New folder/ }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Folder name').fill(parent);
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  const parentItem = page.getByRole('treeitem', { name: new RegExp(parent) });
  await expect(parentItem).toBeVisible();

  // Add a child via the parent's actions menu.
  await page.getByRole('button', { name: `Folder actions for ${parent}` }).click();
  await page.getByRole('menuitem', { name: 'New subfolder' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Folder name').fill(child);
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();

  // Expand the parent → child appears in the tree.
  await page.getByRole('button', { name: `Expand ${parent}` }).click();
  await expect(page.getByRole('treeitem', { name: new RegExp(child) })).toBeVisible();

  // Open the parent → its contents region lists the child.
  await parentItem.click();
  const region = page.getByRole('region', { name: new RegExp(parent) });
  await expect(region.getByText(child)).toBeVisible();

  // Clean up.
  await page.getByRole('button', { name: `Folder actions for ${parent}` }).first().click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
});
