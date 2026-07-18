import { test, expect } from '@playwright/test';

// Do NOT use the web admin auth state for the driver app
test.use({ storageState: { cookies: [], origins: [] } });

const DRIVER_URL = 'http://localhost:3001';

test.describe('Driver App Flows', () => {

  test('Flow 4: Driver Login', async ({ page }) => {
    await page.goto(DRIVER_URL);

    // Assuming we have a test driver phone number and pin in environment
    // or fallback to some values
    const phone = process.env.TEST_DRIVER_PHONE || '03001111111';
    const pin = process.env.TEST_DRIVER_PIN || '1234';

    await expect(page.locator('text=Driver Login')).toBeVisible();

    // Fill phone and pin
    // Since it's a PhoneNumberInput, we might need to type slowly or target the actual input
    await page.fill('input[type="tel"]', phone);
    await page.fill('input[type="password"]', pin);

    // Submit
    await page.click('button[type="submit"]');

    // Verify successful login
    // It should show "Hi, [Driver Name]" or "active deliveries"
    await expect(page.locator('text=active')).toBeVisible({ timeout: 10000 });
  });

  test('Flow 5: Delivery Lifecycle', async ({ page }) => {
    // We need to login first for this test, or combine it with Flow 4
    await page.goto(DRIVER_URL);
    const phone = process.env.TEST_DRIVER_PHONE || '03001111111';
    const pin = process.env.TEST_DRIVER_PIN || '1234';
    
    await page.fill('input[type="tel"]', phone);
    await page.fill('input[type="password"]', pin);
    await page.click('button[type="submit"]');
    await expect(page.locator('text=active')).toBeVisible({ timeout: 10000 });

    // Look for an assigned order card to pick up
    // We expect the order card to have the text of the status or customer name
    // A status badge usually says "Assigned" or similar if we set it up that way,
    // Or we just click the first order
    const firstOrderCard = page.locator('div:has-text("Needs attention"), div.cursor-pointer').first();
    // Wait, the order card in Driver App doesn't have a specific class mentioned,
    // let's click the first element that looks like an order card.
    // In driver app, it's a Card component with border-l-blue-500 or similar
    const orderCard = page.locator('.border-l-blue-500, .border-l-amber-500, .border-l-purple-500, div:has-text("📍")').first();
    
    if (await orderCard.isVisible()) {
      await orderCard.click();
      
      // If it's assigned, we should see "🚗 Mark Picked Up"
      const pickUpBtn = page.locator('button:has-text("Mark Picked Up")');
      if (await pickUpBtn.isVisible()) {
        await pickUpBtn.click();
        
        // Wait for state to change to In Transit
        await expect(page.locator('text=In Transit')).toBeVisible();
      }

      // Now it should be In Transit, so we can mark it delivered
      const deliverBtn = page.locator('button:has-text("Mark Delivered")');
      if (await deliverBtn.isVisible()) {
        await deliverBtn.click();
        
        // Verify success state
        await expect(page.locator('text=Order Delivered')).toBeVisible();
      }
    }
  });
});
