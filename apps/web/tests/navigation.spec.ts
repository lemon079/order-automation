import { test, expect } from '@playwright/test';
import { getE2EContext, routes, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

// Fail the test if Next.js renders its runtime error overlay for a route.
async function expectNoErrorOverlay(page: import('@playwright/test').Page) {
  await expect(page.getByText(/Unhandled Runtime Error|Application error/i)).toHaveCount(0);
}

test.describe('Business picker + navigation', () => {
  test('/businesses lists the seeded business and opens it', async ({ page }) => {
    await page.goto(routes.businesses);
    await expect(page.getByText('E2E Test Business')).toBeVisible({ timeout: 15000 });

    await page.getByText('E2E Test Business').first().click();
    await page.waitForURL(/\/org\/[^/]+\/business\/[^/]+\//, { timeout: 15000 });
    expect(page.url()).toContain(`/org/${ctx.orgId}/business/`);
  });

  const pages: Array<[string, (o: string, b: string) => string]> = [
    ['dashboard', routes.dashboard],
    ['orders', routes.orders],
    ['drafts', routes.drafts],
    ['products', routes.products],
    ['drivers', routes.drivers],
    ['settings', routes.settings],
    ['agent-test', routes.agentTest],
  ];

  test('Settings shows a friendly setup nudge until details are filled', async ({ page }) => {
    const sb = admin();
    const { data: before } = await sb
      .from('businesses').select('jazzcash_number, support_phones').eq('id', ctx.businessId).single();

    // No details configured → nudge should appear.
    await sb.from('businesses').update({ jazzcash_number: null, support_phones: [] }).eq('id', ctx.businessId);
    await sb.from('business_knowledge').delete().eq('business_id', ctx.businessId);
    try {
      await page.goto(routes.dashboard(ctx.orgId, ctx.businessId));
      const settingsLink = page.getByRole('link', { name: /settings/i });
      await expect(settingsLink).toBeVisible({ timeout: 15000 });
      await expect(settingsLink.locator('.bg-amber-400')).toBeVisible({ timeout: 15000 });

      // Configure something → nudge clears on next load.
      await sb.from('businesses').update({ jazzcash_number: '+923009998877' }).eq('id', ctx.businessId);
      await page.goto(routes.orders(ctx.orgId, ctx.businessId));
      await expect(page.getByRole('link', { name: /settings/i })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('link', { name: /settings/i }).locator('.bg-amber-400')).toHaveCount(0);
    } finally {
      await sb.from('businesses')
        .update({ jazzcash_number: before?.jazzcash_number ?? null, support_phones: before?.support_phones ?? [] })
        .eq('id', ctx.businessId);
    }
  });

  for (const [name, build] of pages) {
    test(`page loads: ${name}`, async ({ page }) => {
      const res = await page.goto(build(ctx.orgId, ctx.businessId), { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `${name} HTTP status`).toBeLessThan(400);
      await expectNoErrorOverlay(page);
      // We stayed on the business route (not bounced to /signin or an error).
      expect(page.url()).toContain(`/business/${ctx.businessId}/`);
      // Page content rendered: a real heading in the main area is visible
      // (sidebar labels are <span>s, so this targets page content).
      await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 });
    });
  }
});
