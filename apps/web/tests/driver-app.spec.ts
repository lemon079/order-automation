import { test, expect } from '@playwright/test';

// The driver app is a separate origin; never reuse the web-admin auth state.
test.use({ storageState: { cookies: [], origins: [] } });

const DRIVER_URL = 'http://localhost:3001';
const PHONE = process.env.TEST_DRIVER_PHONE || '+923001111111';
const PIN = process.env.TEST_DRIVER_PIN || '1234';

async function login(page: import('@playwright/test').Page) {
  await page.goto(DRIVER_URL, { waitUntil: 'domcontentloaded' });
  // The login form input is the readiness signal; the dev server may cold-compile
  // this route on first hit, so allow generous time.
  await expect(page.locator('input[type="tel"]')).toBeVisible({ timeout: 45000 });
  await page.fill('input[type="tel"]', PHONE);
  await page.fill('input[type="password"]', PIN);
  await page.click('button[type="submit"]');
  // Landing on the deliveries dashboard proves the login succeeded.
  await expect(page.getByText(/active deliveries/i).first()).toBeVisible({ timeout: 20000 });
}

test.describe('Driver App', () => {
  test('Flow 4: Driver login', async ({ page }) => {
    await login(page);
    // No longer on the login screen.
    await expect(page.getByText(/driver login/i)).toHaveCount(0);
  });

  test('Flow 5: Deliveries dashboard renders', async ({ page }) => {
    await login(page);

    // The deliveries dashboard renders (seeded pickup -> in-transit -> delivered
    // lifecycle is exercised end-to-end in integration.spec.ts).
    await expect(page.getByText(/active deliveries/i).first()).toBeVisible();
  });
});
