import { test, expect, type Page } from '@playwright/test';
import { getE2EContext, routes, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

// Keep the seeded business tidy: remove products these tests created.
test.afterAll(async () => {
  await admin().from('products').delete().eq('business_id', ctx.businessId).like('name', 'E2E %');
});

async function addProduct(page: Page, name: string, price: string, qty: string) {
  await page.getByRole('button', { name: /add product/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('e.g. Paracetamol 500mg').fill(name);
  await dialog.getByPlaceholder('0.00').fill(price);
  await dialog.getByPlaceholder('0', { exact: true }).fill(qty);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
}

test.describe('Products', () => {
  test('list renders', async ({ page }) => {
    await page.goto(routes.products(ctx.orgId, ctx.businessId));
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible({ timeout: 15000 });
  });

  test('create a product → persisted and findable', async ({ page }) => {
    const name = `E2E Widget ${Date.now()}`;
    await page.goto(routes.products(ctx.orgId, ctx.businessId));
    await addProduct(page, name, '250', '10');

    // Filter to it by name so pagination can't hide a freshly-added row.
    await page.getByPlaceholder('Search products...').fill(name);
    await expect(page.locator('tbody').getByText(name)).toBeVisible({ timeout: 15000 });
  });

  test('delete a product → removed from the table', async ({ page }) => {
    const name = `E2E ToDelete ${Date.now()}`;
    await page.goto(routes.products(ctx.orgId, ctx.businessId));
    await addProduct(page, name, '99', '5');

    await page.getByPlaceholder('Search products...').fill(name);
    const row = page.getByRole('row', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });
    await expect(row).toBeVisible({ timeout: 15000 });

    await row.getByRole('button').last().click();
    await page.getByRole('menuitem', { name: /delete/i }).click();
    const confirm = page.getByRole('dialog').filter({ hasText: /delete product/i });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /delete product/i }).click();

    // Search is still filtering to this name → the table body no longer holds it.
    await expect(page.locator('tbody').getByText(name)).toBeHidden({ timeout: 15000 });
  });
});
