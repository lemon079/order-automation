import { test, expect } from '@playwright/test';
import { getE2EContext, routes, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

test.afterAll(async () => {
  await admin().from('business_knowledge').delete().eq('business_id', ctx.businessId);
});

test.describe('Business Knowledge (Settings)', () => {
  test('section renders', async ({ page }) => {
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    // CardTitle renders as text, not an ARIA heading.
    await expect(page.getByText('Common Customer Questions', { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#k-content')).toBeVisible();
  });

  test('add a knowledge item → appears in the list', async ({ page }) => {
    const title = `E2E Hours ${Date.now()}`;
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#k-content')).toBeVisible({ timeout: 15000 });

    await page.locator('#k-title').fill(title);
    await page.locator('#k-content').fill('We deliver 9am to 11pm within 5km.');
    await page.getByRole('button', { name: /add question/i }).click();

    await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/9am to 11pm/i)).toBeVisible();
  });

  test('list becomes scrollable after two items', async ({ page }) => {
    // Exactly three items → the cap + scroll should engage.
    await admin().from('business_knowledge').delete().eq('business_id', ctx.businessId);
    await admin().from('business_knowledge').insert([
      { business_id: ctx.businessId, title: 'K1', content: 'one' },
      { business_id: ctx.businessId, title: 'K2', content: 'two' },
      { business_id: ctx.businessId, title: 'K3', content: 'three' },
    ]);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    const list = page.getByTestId('knowledge-list');
    await expect(list).toBeVisible({ timeout: 15000 });
    const overflowY = await list.evaluate((el) => getComputedStyle(el).overflowY);
    expect(overflowY).toBe('auto');
  });

  test('ready-made suggestion adds a Q&A in one tap', async ({ page }) => {
    await admin().from('business_knowledge').delete().eq('business_id', ctx.businessId);
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));

    // The payment Q&A is always offered (derived from settings).
    await expect(page.getByText(/Ready from your shop settings/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();

    // It moves into the saved list.
    await expect(
      page.getByTestId('knowledge-list').getByText('What payment methods do you accept?')
    ).toBeVisible({ timeout: 15000 });
  });

  test('delete a knowledge item → removed', async ({ page }) => {
    const title = `E2E Del ${Date.now()}`;
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#k-content')).toBeVisible({ timeout: 15000 });

    await page.locator('#k-title').fill(title);
    await page.locator('#k-content').fill('temporary policy to delete');
    await page.getByRole('button', { name: /add question/i }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });

    // The list row carrying this title → its delete (last) icon button.
    const row = page.locator('div.rounded-lg', { hasText: title }).first();
    await row.getByRole('button').last().click();
    await expect(page.getByText(title)).toBeHidden({ timeout: 15000 });
  });
});
