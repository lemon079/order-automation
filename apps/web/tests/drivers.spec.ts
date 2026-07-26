import { test, expect } from '@playwright/test';
import { getE2EContext, routes, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

// Remove drivers these tests created, but keep the seeded "E2E Test Driver"
// that the order-assignment spec relies on.
test.afterAll(async () => {
  await admin()
    .from('drivers')
    .delete()
    .eq('business_id', ctx.businessId)
    .like('name', 'E2E %')
    .neq('name', 'E2E Test Driver');
});

// Unique-ish local phone digits so each created driver is distinct.
function uniquePhone(): string {
  return '+92300' + String(Date.now()).slice(-7);
}

test.describe('Drivers', () => {
  test('list renders', async ({ page }) => {
    await page.goto(routes.drivers(ctx.orgId, ctx.businessId));
    await expect(page.getByRole('heading', { name: /drivers/i })).toBeVisible({ timeout: 15000 });
  });

  test('clicking a driver opens a details modal', async ({ page }) => {
    await page.goto(routes.drivers(ctx.orgId, ctx.businessId));
    // The seeded "E2E Test Driver" row is always present.
    const row = page.locator('div.flex.items-center.justify-between', { hasText: 'E2E Test Driver' }).first();
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'E2E Test Driver' })).toBeVisible();
    await expect(dialog.getByText('Phone number')).toBeVisible();
    await expect(dialog.getByText('WhatsApp number')).toBeVisible();
    await expect(dialog.getByText('Active deliveries')).toBeVisible();
    await expect(dialog.getByText('Driver since')).toBeVisible();
  });

  test('create a driver → appears in the list', async ({ page }) => {
    const name = `E2E Driver ${Date.now()}`;
    await page.goto(routes.drivers(ctx.orgId, ctx.businessId));

    await page.getByRole('button', { name: /add driver|new driver/i }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder('e.g. Dan Swift').fill(name);
    await dialog.locator('input[type="tel"]').fill(uniquePhone());
    await dialog.getByPlaceholder('••••').fill('1234');
    await dialog.getByRole('button', { name: /add driver/i }).click();

    await expect(dialog).toBeHidden({ timeout: 15000 });
    await expect(page.getByText(name)).toBeVisible({ timeout: 15000 });
  });

  test('delete a driver → removed from the list', async ({ page }) => {
    const name = `E2E DelDriver ${Date.now()}`;
    await page.goto(routes.drivers(ctx.orgId, ctx.businessId));

    // Create one to delete.
    await page.getByRole('button', { name: /add driver|new driver/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. Dan Swift').fill(name);
    await dialog.locator('input[type="tel"]').fill(uniquePhone());
    await dialog.getByPlaceholder('••••').fill('1234');
    await dialog.getByRole('button', { name: /add driver/i }).click();
    await expect(page.getByText(name)).toBeVisible({ timeout: 15000 });

    // Target the specific driver row (only rows use justify-between + the name),
    // not the enclosing list card, then click its single (delete) icon button.
    const row = page.locator('div.flex.items-center.justify-between', { hasText: name }).first();
    await row.getByRole('button').last().click();

    const confirm = page.getByRole('dialog').filter({ hasText: /delete driver/i });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /delete driver/i }).click();

    // Assert the driver ROW is gone (the confirm dialog also echoes the name).
    await expect(page.locator('div.flex.items-center.justify-between', { hasText: name })).toHaveCount(0, { timeout: 15000 });
  });
});
