import { test, expect } from '@playwright/test';
import { admin } from './helpers';

// Fresh, org-less user → must go through onboarding. Do not reuse the seeded auth.
test.use({ storageState: { cookies: [], origins: [] } });

const email = `e2e-onboard-${Date.now()}@example.com`;
const password = 'password123';
let userId: string;

test.beforeAll(async () => {
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
});

test.afterAll(async () => {
  const sb = admin();
  // Delete any org(s) this user created during onboarding, then the user.
  const { data: members } = await sb.from('organization_members').select('organization_id').eq('user_id', userId);
  for (const m of members ?? []) {
    await sb.from('businesses').delete().eq('organization_id', m.organization_id);
    await sb.from('organization_members').delete().eq('organization_id', m.organization_id);
    await sb.from('organizations').delete().eq('id', m.organization_id);
  }
  if (userId) await sb.auth.admin.deleteUser(userId);
});

test('org-less user completes onboarding via the OTP flow', async ({ page }) => {
  // Sign in → the app sends a user with no organization to /onboarding.
  await page.goto('/signin');
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL(/\/onboarding/, { timeout: 20000 });

  // Step 1 — business details (type defaults to Restaurant).
  await page.getByPlaceholder('e.g. Acme Logistics, Swift Delivery Co.').fill('E2E Onboarding Biz');
  await page.getByPlaceholder('e.g. 123 Logistics St, New York, NY').fill('1 Onboarding Way');
  // PhoneNumberInput fixes the +92 country code; type only the national digits.
  const tel = page.locator('input[type="tel"]').first();
  await tel.click();
  await tel.pressSequentially('3001234567', { delay: 20 });

  const continueBtn = page.getByRole('button', { name: /continue/i });
  await expect(continueBtn).toBeEnabled({ timeout: 10000 });
  await continueBtn.click();

  // Step 1b — OTP. SKIP_PHONE_VERIFICATION=true accepts any 6-digit code.
  await expect(page.getByText(/verify your phone/i)).toBeVisible({ timeout: 15000 });
  await page.getByPlaceholder('••••••').fill('123456');
  await page.getByRole('button', { name: /verify.*continue/i }).click();

  // Step 2 — drivers. Finish without adding one.
  await expect(page.getByRole('button', { name: /finish setup/i })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: /finish setup/i }).click();

  // Onboarding complete → routed off /onboarding onto a signed-in surface.
  await page.waitForURL(/\/(businesses|org)\b/, { timeout: 20000 });
  expect(new URL(page.url()).pathname).not.toContain('/onboarding');

  // The business was created and marked phone-verified.
  const { data: members } = await admin().from('organization_members').select('organization_id').eq('user_id', userId);
  const orgId = members?.[0]?.organization_id;
  expect(orgId).toBeTruthy();
  const { data: biz } = await admin().from('businesses').select('phone, phone_verified').eq('organization_id', orgId!).single();
  expect(biz?.phone_verified).toBe(true);
  expect(biz?.phone).toBe('+923001234567');
});
