import { test, expect } from '@playwright/test';
import { getE2EContext, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

// Each test seeds a fresh open request; clean up everything for this business
// afterwards so runs don't accumulate rows.
test.beforeEach(async () => {
  await admin().from('support_requests').insert({
    business_id: ctx.businessId,
    customer_phone: '+923001234567',
    reason: 'E2E stuck customer',
    status: 'open',
  });
});

test.afterEach(async () => {
  await admin().from('support_requests').delete().eq('business_id', ctx.businessId);
});

test('support page lists open requests', async ({ page }) => {
  const supportUrl = `/org/${ctx.orgId}/business/${ctx.businessId}/support`;
  await page.goto(supportUrl);

  await expect(page.getByRole('heading', { name: /support requests/i })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('E2E stuck customer')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('+923001234567')).toBeVisible();
});

test('mark resolved removes it from the open list', async ({ page }) => {
  const supportUrl = `/org/${ctx.orgId}/business/${ctx.businessId}/support`;
  await page.goto(supportUrl);

  const row = page.locator('div', { hasText: 'E2E stuck customer' }).filter({
    has: page.getByRole('button', { name: /mark resolved/i }),
  }).first();
  await expect(row).toBeVisible({ timeout: 15000 });

  await row.getByRole('button', { name: /mark resolved/i }).click();

  // resolveSupportRequest + router.refresh() re-renders the list: the row moves
  // to the "Resolved" section and loses its action button. Wait for that effect
  // (don't reload — that races ahead of the async server action persisting).
  await expect(page.getByRole('button', { name: /mark resolved/i })).toHaveCount(0, { timeout: 15000 });
  // The request itself still shows (now under Resolved), just no action button.
  await expect(page.getByText('E2E stuck customer')).toBeVisible();
});
