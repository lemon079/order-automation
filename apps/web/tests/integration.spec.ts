import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

// Do NOT use the default storage state for this whole file
// We will manually manage contexts
test.use({ storageState: { cookies: [], origins: [] } });

const DRIVER_URL = 'http://localhost:3001';

test.describe('End-to-End Integration Flow', () => {
  test('Flow 6: Real-time Dispatch & Delivery', async ({ browser }) => {
    test.setTimeout(120000); // Increased timeout to 120s

    console.log("TEST START: Setup Admin Context");

    // 1. Setup Admin Context (use saved auth)
    const adminContext = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
    const adminPage = await adminContext.newPage();

    // 2. Setup Driver Context (clean state)
    const driverContext = await browser.newContext();
    const driverPage = await driverContext.newPage();

    // --- ADMIN ACTIONS ---
    // Navigate admin to dashboard
    await adminPage.goto('/signin');
    
    // We should be redirected by middleware to a dashboard if already logged in
    await adminPage.waitForURL(/\/org\/[^/]+/);

    // Fetch the correct E2E Test Organization ID from DB
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);
    const { data: orgData } = await supabase.from('organizations').select('id').eq('name', 'E2E Test Organization').single();
    expect(orgData).toBeTruthy();
    const orgId = orgData!.id;

    // Navigate explicitly to the E2E Test Organization to avoid flakiness if the user has multiple orgs
    await adminPage.goto(`/org/${orgId}/orders/new`);
    await adminPage.waitForURL(`/org/${orgId}/orders/new`);

    // Create a new order
    const uniqueCustomer = `Integration Test ${Date.now()}`;
    await adminPage.fill('input[name="customer_name"]', uniqueCustomer);
    await adminPage.fill('input[name="customer_phone"]', '03001234567');
    await adminPage.fill('#dropoff_address', '456 Integration Road');
    await adminPage.fill('input[name="items.0.name"]', 'Integration Product');
    await adminPage.fill('input[name="items.0.price"]', '1000');
    await adminPage.click('button[type="submit"]');

    // Wait for redirect back to orders or dashboard
    await expect(adminPage.locator('text=Order created successfully')).toBeVisible();
    
    // Go back to dashboard to assign
    await adminPage.goto(`/org/${orgId}/dashboard`);
    
    // Find the order we just created
    console.log(`TEST: Click pending card for ${uniqueCustomer}`);
    // Click the pending card
    const pendingCard = adminPage.locator(`.border-l-amber-500:has-text("${uniqueCustomer}")`).first();
    await pendingCard.click();

    console.log("TEST: Click Unassigned");
    // Click the assignment dropdown
    await adminPage.click('button:has-text("Unassigned")');
    console.log("TEST: Select Test Driver");
    const testDriver = adminPage.locator('[role="menu"] [role="menuitem"]', { hasText: 'E2E Test Driver' }).first();
    try {
      await expect(testDriver).toBeVisible({ timeout: 5000 });
      await testDriver.click();
    } catch (e) {
      await adminPage.screenshot({ path: 'test-results/debug-admin-dropdown.png' });
      const html = await adminPage.content();
      const fs = require('fs');
      fs.writeFileSync('test-results/debug-admin-dropdown.html', html);
      throw e;
    }

    console.log("TEST: Wait for Mark In Transit");
    // Wait for the admin UI to reflect "Assigned" status (e.g. button changes to "Mark In Transit")
    await expect(adminPage.locator('button:has-text("Mark In Transit")').first()).toBeVisible();

    console.log("TEST: Starting Driver App Flow");
    // --- DRIVER ACTIONS ---
    driverPage.on('console', msg => console.log(`DRIVER APP LOG: ${msg.text()}`));
    driverPage.on('response', response => {
      if (response.status() >= 400) {
        console.log(`DRIVER HTTP ${response.status()}: ${response.url()}`);
      }
    });
    // Driver logs in
    await driverPage.goto(DRIVER_URL);
    console.log("TEST: Driver filling login form");
    const phone = process.env.TEST_DRIVER_PHONE || '+923001111111';
    const pin = process.env.TEST_DRIVER_PIN || '1234';
    await driverPage.fill('input[type="tel"]', phone);
    await driverPage.fill('input[type="password"]', pin);
    await driverPage.click('button[type="submit"]');
    
    console.log("TEST: Driver wait for active deliveries card");
    // Driver finds the assigned order using the customer name
    const driverOrderCard = driverPage.locator(`.cursor-pointer:has-text("${uniqueCustomer}")`).first();
    try {
      await expect(driverOrderCard).toBeVisible({ timeout: 15000 });
      await driverOrderCard.click();
    } catch (e) {
      await driverPage.screenshot({ path: 'test-results/debug-driver-page.png' });
      const html = await driverPage.content();
      const fs = require('fs');
      fs.writeFileSync('test-results/debug-driver-page.html', html);
      console.log("DRIVER PAGE HTML SAVED.");
      throw e;
    }

    // Driver marks as picked up
    await driverPage.click('button:has-text("Mark Picked Up")');
    await expect(driverPage.locator('text=In Transit')).toBeVisible();

    // --- REALTIME VERIFICATION (ADMIN) ---
    // The admin board should automatically update to "In Transit" without a page reload
    // In our UI, "In Transit" orders have a purple border
    // Wait for the modal button to update to "Mark Delivered" or the card to move
    await expect(adminPage.locator('button:has-text("Mark Delivered")').first()).toBeVisible({ timeout: 15000 });

    // --- DRIVER ACTIONS ---
    // Driver marks as delivered
    await driverPage.click('button:has-text("Mark Delivered")');
    await expect(driverPage.locator('text=Order Delivered')).toBeVisible();

    // --- REALTIME VERIFICATION (ADMIN) ---
    // The modal should reflect delivered status
    await expect(adminPage.locator('text=Delivered successfully').first()).toBeVisible({ timeout: 15000 });

    // Close contexts
    await adminContext.close();
    await driverContext.close();
  });
});
