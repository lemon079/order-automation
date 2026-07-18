import { test, expect } from '@playwright/test';

// Use the saved authentication state
test.use({ storageState: 'playwright/.auth/user.json' });

let orgId: string;

test.beforeEach(async ({ page }) => {
  // Navigate to signin; the middleware will redirect authenticated users to their dashboard.
  await page.goto('/signin');
  await page.waitForURL(/\/org\/[^/]+\/dashboard/, { timeout: 10000 });
  
  // Extract orgId from the URL (e.g. /org/uuid-1234/dashboard)
  const url = new URL(page.url());
  const pathParts = url.pathname.split('/');
  orgId = pathParts[2];
  
  expect(orgId).toBeTruthy();
});

test.describe('Web Admin Flows', () => {

  test('Flow 1: Order Creation', async ({ page }) => {
    // Navigate to new order page
    await page.goto(`/org/${orgId}/orders/new`);

    // Fill customer info
    await page.fill('input[name="customer_name"]', 'E2E Test Customer');
    await page.fill('input[name="customer_phone"]', '03001234567');
    await page.fill('#dropoff_address', '123 E2E Street, Testing City');

    // Add an item
    await page.fill('input[name="items.0.name"]', 'Test Product');
    await page.fill('input[name="items.0.price"]', '150');
    // Quantity defaults to 1 usually
    
    // Submit the form
    await page.click('button[type="submit"]');

    // Should redirect to dashboard or orders list
    await page.waitForURL(/\/org\/[^/]+\/orders$/, { timeout: 10000 });
    // Toast appears but might quickly disappear or be unmounted due to navigation, 
    // so we rely on the URL redirect as proof of success instead.
  });

  test('Flow 2: Driver Assignment', async ({ page }) => {
    await page.goto(`/org/${orgId}/dashboard`);

    // Find the first pending order card and click it
    // We assume there's at least one pending order (from Flow 1)
    const pendingCard = page.locator('.border-l-amber-500').first();
    await pendingCard.click();

    // The order details modal/sheet should open
    await expect(page.locator('span:has-text("Driver Assignment")').first()).toBeVisible();

    // Click the assignment dropdown
    await page.click('button:has-text("Unassigned")');

    // Select the first driver from the dropdown list
    const firstDriver = page.locator('[role="menuitem"]').first();
    await firstDriver.click({ force: true });

    // Verify status changes to assigned (button changes or card moves)
    await expect(page.locator('button:has-text("Mark In Transit")')).toBeVisible();
  });

  test('Flow 3: Order Cancellation', async ({ page }) => {
    await page.goto(`/org/${orgId}/dashboard`);

    // Find a pending or assigned order card and click it
    const activeCard = page.locator('.border-l-amber-500, .border-l-blue-500').first();
    await activeCard.click();

    // Ensure the modal is open
    await expect(page.locator('text=Cancel Order')).toBeVisible();

    // Cancel order
    await page.click('button:has-text("Cancel Order")');
    
    // Confirm cancellation in the alert dialog
    await page.click('button:has-text("Cancel Order")');

    // Verify it disappears from the active Kanban board columns 
    // or the sheet closes and toast appears
    await expect(page.locator('span:has-text("Driver Assignment")').first()).toBeHidden();
  });
});
