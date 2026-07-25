import { test, expect } from '@playwright/test';
import fs from 'fs';
import { getE2EContext, routes } from './helpers';

// Manage contexts manually; do not apply the default web-admin storage state.
test.use({ storageState: { cookies: [], origins: [] } });

const DRIVER_URL = 'http://localhost:3001';

test.describe('End-to-End Integration Flow', () => {
  test('Flow 6: Real-time dispatch & delivery', async ({ browser }) => {
    test.setTimeout(120000);

    const { orgId, businessId } = await getE2EContext();

    // Admin context (saved auth) + a clean driver context.
    const adminContext = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
    const adminPage = await adminContext.newPage();
    const driverContext = await browser.newContext();
    const driverPage = await driverContext.newPage();

    try {
      // --- ADMIN: create an order ---
      const uniqueCustomer = `Integration Test ${Date.now()}`;
      await adminPage.goto(routes.newOrder(orgId, businessId));
      await adminPage.fill('#customer_name', uniqueCustomer);
      await adminPage.fill('#customer_phone', '03001234567');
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
      driverPage.on('console', msg => console.log(`DRIVER LOG: ${msg.text()}`));
      await driverPage.goto(DRIVER_URL);
      await driverPage.fill('input[type="tel"]', process.env.TEST_DRIVER_PHONE || '+923001111111');
      await driverPage.fill('input[type="password"]', process.env.TEST_DRIVER_PIN || '1234');
      await driverPage.click('button[type="submit"]');

      const driverOrderCard = driverPage.locator(`.cursor-pointer:has-text("${uniqueCustomer}")`).first();
      try {
        await expect(driverOrderCard).toBeVisible({ timeout: 20000 });
      } catch (e) {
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
      await expect(driverPage.getByText(/order delivered|delivered/i).first()).toBeVisible({ timeout: 15000 });

      // --- ADMIN (realtime): reflects delivered ---
      await expect(adminPage.getByText(/delivered/i).first()).toBeVisible({ timeout: 20000 });
    } finally {
      await adminContext.close();
      await driverContext.close();
    }
  });
});
