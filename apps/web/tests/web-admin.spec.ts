import { test, expect, type Page } from '@playwright/test';
import { admin, getE2EContext, routes, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
const createdCustomers: string[] = [];

test.beforeAll(async () => {
  ctx = await getE2EContext();
});

test.afterAll(async () => {
  if (createdCustomers.length > 0 && ctx) {
    await admin()
      .from('orders')
      .delete()
      .eq('business_id', ctx.businessId)
      .in('customer_name', createdCustomers);
  }
});

/** Create an order through the UI and return the unique customer name used. */
async function createOrder(page: Page, label: string): Promise<string> {
  const customer = `${label} ${Date.now()}`;
  createdCustomers.push(customer);
  await page.goto(routes.newOrder(ctx.orgId, ctx.businessId));

  await page.fill('#customer_name', customer);
  const phoneInput = page.locator('input[type="tel"]').first();
  await phoneInput.click();
  await phoneInput.pressSequentially('3001234567', { delay: 15 });
  await page.fill('#dropoff_address', '123 E2E Street, Testing City');

  // First item row shows a custom-name input because no product is selected yet.
  await page.fill('input[name="items.0.name"]', 'Test Product');
  await page.fill('input[name="items.0.price"]', '150');

  await page.getByRole('button', { name: /create order/i }).click();
  // Wait for the success toast (mutation resolved) before the redirect, which is
  // more robust than the URL race alone.
  await expect(page.getByText(/order created successfully/i)).toBeVisible({ timeout: 30000 });
  await page.waitForURL(/\/orders$/, { timeout: 15000 });
  return customer;
}

test.describe('Orders / dashboard', () => {
  test('create an order → success and redirect to the orders list', async ({ page }) => {
    const customer = await createOrder(page, 'Create Flow');
    // Landed on the orders list; the new order is listed.
    await expect(page.getByText(customer).first()).toBeVisible({ timeout: 15000 });
  });

  test('order creation is blocked when required fields are missing', async ({ page }) => {
    await page.goto(routes.newOrder(ctx.orgId, ctx.businessId));
    await page.getByRole('button', { name: /create order/i }).click();
    await expect(page.locator('p.text-destructive').first()).toBeVisible({ timeout: 5000 });
    expect(page.url()).toContain('/orders/new');
  });

  test('assign a driver to a pending order', async ({ page }) => {
    const customer = await createOrder(page, 'Assign Flow');
    await page.goto(routes.dashboard(ctx.orgId, ctx.businessId));

    // Pending orders render with an amber left border.
    const card = page.locator(`.border-l-amber-500:has-text("${customer}")`).first();
    await expect(card).toBeVisible({ timeout: 15000 });
    await card.click();

    // Detail sheet → driver assignment dropdown.
    await expect(page.getByText('Driver Assignment').first()).toBeVisible();
    await page.getByRole('button', { name: /unassigned/i }).click();
    await page.getByRole('menuitem', { name: /E2E Test Driver/i }).first().click();

    // Assigning moves the order straight to "assigned", so the primary action
    // becomes "Mark In Transit" and the dropdown trigger shows the driver name.
    await expect(page.getByRole('button', { name: /E2E Test Driver/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /mark in transit/i }).first()).toBeVisible({ timeout: 15000 });
  });

  test('cancel an order', async ({ page }) => {
    const customer = await createOrder(page, 'Cancel Flow');
    await page.goto(routes.dashboard(ctx.orgId, ctx.businessId));

    const card = page.locator(`.border-l-amber-500:has-text("${customer}")`).first();
    await expect(card).toBeVisible({ timeout: 15000 });
    await card.click();

    // Cancelling is immediate (no confirm dialog) and closes the detail sheet.
    await page.getByRole('button', { name: /cancel order/i }).first().click();
    // exact:true → only the section header <span>, not the "Confirm Driver Assignment" button.
    await expect(page.getByText('Driver Assignment', { exact: true })).toBeHidden({ timeout: 15000 });

    await expect.poll(async () => {
      const { data } = await admin()
        .from('orders')
        .select('status')
        .eq('business_id', ctx.businessId)
        .eq('customer_name', customer)
        .maybeSingle();
      return data?.status;
    }, { timeout: 15000 }).toBe('cancelled');
  });
});
