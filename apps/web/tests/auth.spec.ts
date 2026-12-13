import { test, expect } from '@playwright/test';
import { admin } from './helpers';

const EMAIL = process.env.TEST_USER_EMAIL || 'test@example.com';

// ─── Signed-out flows ──────────────────────────────────────────────────────────
test.describe('Auth (signed out)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('sign-in page renders with email, password and Google', async ({ page }) => {
    await page.goto('/signin');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /forgot password/i })).toBeVisible();
  });

  test('invalid credentials keep the user on /signin with an error', async ({ page }) => {
    await page.goto('/signin');
    await page.fill('input[type="email"]', 'nobody@example.com');
    await page.fill('input[type="password"]', 'wrong-password');
    await page.getByRole('button', { name: /^sign in$/i }).click();

    // An error toast appears and we are NOT redirected away from /signin.
    await expect(page.getByText(/incorrect email or password|invalid/i)).toBeVisible({ timeout: 15000 });
    expect(new URL(page.url()).pathname).toBe('/signin');
  });

  test('empty submit is blocked by client validation', async ({ page }) => {
    await page.goto('/signin');
    await page.getByRole('button', { name: /^sign in$/i }).click();
    await expect(page.locator('p.text-destructive').first()).toBeVisible({ timeout: 5000 });
    expect(new URL(page.url()).pathname).toBe('/signin');
  });

  test('Continue with Google initiates the OAuth redirect', async ({ page }) => {
    await page.goto('/signin');
    const oauthRequest = page.waitForRequest(/auth\/v1\/authorize\?.*provider=google/i, { timeout: 15000 });
    await page.getByRole('button', { name: /continue with google/i }).click();
    const req = await oauthRequest;
    expect(req.url()).toContain('provider=google');
  });

  test('sign-up page renders', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
  });

  test('forgot-password page renders and accepts an email', async ({ page }) => {
    await page.goto('/forgot-password');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await page.fill('input[type="email"]', EMAIL);
    const resetReq = page.waitForResponse(/auth\/v1\/recover/i, { timeout: 15000 });
    await page.getByRole('button').filter({ hasText: /reset|send|continue/i }).first().click();
    const res = await resetReq;
    expect(res.status()).toBeLessThan(500);
    expect(page.url()).toContain('password');
  });

  test('protected route while signed out redirects to /signin', async ({ page }) => {
    await page.goto('/businesses');
    await page.waitForURL(/\/signin/, { timeout: 15000 });
    expect(new URL(page.url()).pathname).toBe('/signin');
  });
});

// ─── Sign-in / sign-out flows ──────────────────────────────────────────────────
// These use a DEDICATED throwaway user, never the shared seeded one: Supabase's
// signOut() defaults to *global* scope and would revoke every session for that
// user — including the saved storage state the rest of the suite depends on.
test.describe('Auth (dedicated user)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const email = `e2e-auth-${Date.now()}@example.com`;
  const password = 'password123';
  let userId: string;

  test.beforeAll(async () => {
    const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
  });

  test.afterAll(async () => {
    if (userId) await admin().auth.admin.deleteUser(userId);
  });

  async function signIn(page: import('@playwright/test').Page) {
    await page.goto('/signin');
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.getByRole('button', { name: /^sign in$/i }).click();
    // Org-less user → routed to onboarding; either way, off /signin.
    await page.waitForURL(/\/(businesses|onboarding|org)\b/, { timeout: 20000 });
  }

  test('successful sign-in lands on a signed-in surface', async ({ page }) => {
    await signIn(page);
    expect(new URL(page.url()).pathname).not.toBe('/signin');
  });

  test('sign out clears the session', async ({ page }) => {
    await signIn(page);
    // /signout is POST-only (the sidebar triggers it via the auth context). Hit
    // the real endpoint with a POST navigation so Set-Cookie clears the session.
    await page.evaluate(() => {
      const f = document.createElement('form');
      f.method = 'POST';
      f.action = '/signout';
      document.body.appendChild(f);
      f.submit();
    });
    await page.waitForURL(/\/signin/, { timeout: 15000 });
    // Confirm the session is really gone: a protected route bounces back to signin.
    await page.goto('/businesses');
    await page.waitForURL(/\/signin/, { timeout: 15000 });
    expect(new URL(page.url()).pathname).toBe('/signin');
  });
});
