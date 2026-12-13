import { test, expect } from '@playwright/test';
import fs from 'fs';
import { admin, getE2EContext, routes } from './helpers';

// Manage contexts manually; do not apply the default web-admin storage state.
test.use({ storageState: { cookies: [], origins: [] } });

const DRIVER_URL = 'http://localhost:3001';

test.describe('End-to-End Integration Flow', () => {
  test('Flow 6: Real-time dispatch & delivery', async ({ browser }) => {
    test.setTimeout(120000);

    const { orgId, businessId } = await getE2EContext();
    const uniqueCustomer = `Integration Test ${Date.now()}`;

    // Admin context (saved auth) + a clean driver context.
    const adminContext = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
    const adminPage = await adminContext.newPage();
    const driverContext = await browser.newContext();
    const driverPage = await driverContext.newPage();

    try {
      // --- ADMIN: create an order ---
      await adminPage.goto(routes.newOrder(orgId, businessId));
      await adminPage.fill('#customer_name', uniqueCustomer);
      const phoneInput = adminPage.locator('input[type="tel"]').first();
      await phoneInput.click();
      await phoneInput.pressSequentially('3001234567', { delay: 15 });
      await adminPage.fill('#dropoff_address', '456 Integration Road');
      await adminPage.fill('input[name="items.0.name"]', 'Integration Product');
      await adminPage.fill('input[name="items.0.price"]', '1000');
      await adminPage.getByRole('button', { name: /create order/i }).click();
      await adminPage.waitForURL(/\/orders$/, { timeout: 20000 });

      // --- ADMIN: assign the driver ---
      await adminPage.goto(routes.dashboard(orgId, businessId));
      const pendingCard = adminPage.locator(`.border-l-amber-500:has-text("${uniqueCustomer}")`).first();
      await expect(pendingCard).toBeVisible({ timeout: 15000 });
      await pendingCard.click();

      await adminPage.getByRole('button', { name: /unassigned/i }).click();
      const testDriver = adminPage.getByRole('menuitem', { name: /E2E Test Driver/i }).first();
      await expect(testDriver).toBeVisible({ timeout: 10000 });
      await testDriver.click();
      // Assignment is recorded in the timeline once it persists.
      await expect(adminPage.getByText(/assigned to e2e test driver/i)).toBeVisible({ timeout: 15000 });

      // Reopen the order with fresh server state so the sheet reflects "assigned"
      // (status → assigned makes the primary action "Mark In Transit").
      await adminPage.goto(routes.dashboard(orgId, businessId));
      await adminPage.locator(`.cursor-pointer:has-text("${uniqueCustomer}")`).first().click();
      await expect(adminPage.getByRole('button', { name: /mark in transit/i }).first()).toBeVisible({ timeout: 15000 });

      // --- DRIVER: log in and open the assigned order ---
      await driverPage.goto(DRIVER_URL);
      await driverPage.fill('input[type="tel"]', process.env.TEST_DRIVER_PHONE || '+923001111111');
      await driverPage.fill('input[type="password"]', process.env.TEST_DRIVER_PIN || '1234');
      await driverPage.click('button[type="submit"]');

      const driverOrderCard = driverPage.locator(`.cursor-pointer:has-text("${uniqueCustomer}")`).first();
      try {
        await expect(driverOrderCard).toBeVisible({ timeout: 20000 });
      } catch (e) {
        fs.mkdirSync('test-results', { recursive: true });
        await driverPage.screenshot({ path: 'test-results/debug-driver-page.png' });
        fs.writeFileSync('test-results/debug-driver-page.html', await driverPage.content());
        throw e;
      }
      await driverOrderCard.click();

      // --- DRIVER: mark picked up → in transit ---
      await driverPage.getByRole('button', { name: /mark picked up/i }).click();
      await expect(driverPage.getByText(/in transit/i).first()).toBeVisible({ timeout: 15000 });

      // --- ADMIN (realtime): board updates to allow "Mark Delivered" without reload ---
      await expect(adminPage.getByRole('button', { name: /mark delivered/i }).first()).toBeVisible({ timeout: 20000 });

      // --- DRIVER: mark delivered ---
      await driverPage.getByRole('button', { name: /mark delivered/i }).click();
      const yesCollected = driverPage.getByRole('button', { name: /yes, collected|confirm delivery/i }).first();
      if (await yesCollected.isVisible({ timeout: 3000 }).catch(() => false)) {
        await yesCollected.click();
      }
      await expect(driverPage.getByText(/order delivered|delivered/i).first()).toBeVisible({ timeout: 15000 });

      // --- ADMIN (realtime + DB): reflects delivered for this specific order ---
      await expect.poll(async () => {
        const { data } = await admin()
          .from('orders')
          .select('status')
          .eq('business_id', businessId)
          .eq('customer_name', uniqueCustomer)
          .maybeSingle();
        return data?.status;
      }, { timeout: 20000 }).toBe('delivered');
      await expect(adminPage.locator(`.border-l-emerald-500:has-text("${uniqueCustomer}")`).first()).toBeVisible({ timeout: 20000 });
    } finally {
      await admin()
        .from('orders')
        .delete()
        .eq('business_id', businessId)
        .eq('customer_name', uniqueCustomer);
      await adminContext.close();
      await driverContext.close();
    }
  });
});
