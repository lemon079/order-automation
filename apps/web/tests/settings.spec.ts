import { test, expect } from '@playwright/test';
import { getE2EContext, routes, admin, type E2EContext } from './helpers';

test.use({ storageState: 'playwright/.auth/user.json' });

let ctx: E2EContext;
test.beforeAll(async () => {
  ctx = await getE2EContext();
});

// The business-phone tests toggle businesses.phone; always leave it unset.
test.afterAll(async () => {
  await admin().from('businesses').update({ phone: null, phone_verified: false }).eq('id', ctx.businessId);
});

// The support-numbers tests write support_phones / support_whatsapp_enabled; reset them.
test.afterAll(async () => {
  await admin().from('businesses').update({ support_phones: [], support_whatsapp_enabled: false }).eq('id', ctx.businessId);
});

test.describe('Settings', () => {
  // A support number is mandatory now — Save is disabled without one, so any
  // test that saves for an unrelated reason (JazzCash, etc.) needs one present.
  test.beforeEach(async () => {
    await admin().from('businesses')
      .update({ support_phones: ['+923009990000'] })
      .eq('id', ctx.businessId);
  });

  test('settings page renders business + profile sections', async ({ page }) => {
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.getByRole('heading', { name: /settings/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Business Phone')).toBeVisible();
  });

  test('save a valid JazzCash number', async ({ page }) => {
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });

    await page.locator('#jazzcash').fill('03009998877');
    await page.getByRole('button', { name: /save settings/i }).click();

    await expect(page.getByText('Settings saved.')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => {
      const { data } = await admin().from('businesses').select('jazzcash_number').eq('id', ctx.businessId).single();
      return data?.jazzcash_number;
    }, { timeout: 10000 }).toBe('+923009998877');
  });

  test('reject an invalid JazzCash value', async ({ page }) => {
    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });

    await page.locator('#jazzcash').fill('not-a-number');
    await page.getByRole('button', { name: /save settings/i }).click();

    // Validation surfaces an error toast and never emits the success toast.
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: /invalid|valid|pakistani/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Settings saved.')).toHaveCount(0);
  });

  test('business phone is read-only once verified (matches onboarding)', async ({ page }) => {
    await admin().from('businesses').update({ phone: '+923005550123', phone_verified: true }).eq('id', ctx.businessId);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    const input = page.locator('#business-phone');
    await expect(input).toBeVisible({ timeout: 15000 });
    await expect(input).toHaveValue('+923005550123');
    await expect(input).toBeDisabled();
    await expect(page.getByText(/verified/i).first()).toBeVisible();
    // No add/verify controls when it's already locked.
    await expect(page.getByRole('button', { name: /send code/i })).toHaveCount(0);
  });

  test('business phone can be added later when onboarding skipped it', async ({ page }) => {
    await admin().from('businesses').update({ phone: null, phone_verified: false }).eq('id', ctx.businessId);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.getByText('Business Phone')).toBeVisible({ timeout: 15000 });
    // Add flow is offered (phone entry + Send code), and it's a one-time action.
    await expect(page.getByRole('button', { name: /send code/i })).toBeVisible();
    await expect(page.getByText(/can.t be changed afterwards/i)).toBeVisible();
  });

  test('support numbers section renders', async ({ page }) => {
    // The section is gated behind a master toggle, and the WhatsApp question only
    // appears once a number is complete — so seed one rather than expecting the
    // whole block unconditionally.
    await admin().from('businesses')
      .update({ support_phones: ['+923009990002'], support_whatsapp_enabled: false })
      .eq('id', ctx.businessId);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('support-numbers')).toBeVisible();
    await expect(page.getByText(/reachable on WhatsApp/i)).toBeVisible();
  });

  test('WhatsApp toggle is hidden until a support number exists', async ({ page }) => {
    await admin().from('businesses')
      .update({ support_phones: [], support_whatsapp_enabled: false })
      .eq('id', ctx.businessId);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });

    // A support number is mandatory, so the input is always shown — but with no
    // number typed there is nothing to be "reachable on WhatsApp", and Save is
    // blocked until one exists.
    await expect(page.getByTestId('support-numbers')).toBeVisible();
    await expect(page.getByText(/reachable on WhatsApp/i)).toBeHidden();
    await expect(page.getByText(/support number is required/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /save settings/i })).toBeDisabled();

    // Only a complete number unlocks both.
    const input = page.getByTestId('support-numbers').locator('input[type="tel"]').first();
    await input.click();
    await input.pressSequentially('3009990003', { delay: 20 });
    await expect(page.getByText(/reachable on WhatsApp/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /save settings/i })).toBeEnabled();
  });

  test('save support numbers persists them', async ({ page }) => {
    // Start from a clean, valid state so this doesn't inherit another test's
    // (e.g. an invalid JazzCash value left in the form would make the save throw).
    await admin().from('businesses')
      .update({ jazzcash_number: null, support_phones: [], support_whatsapp_enabled: false })
      .eq('id', ctx.businessId);

    await page.goto(routes.settings(ctx.orgId, ctx.businessId));
    await expect(page.locator('#jazzcash')).toBeVisible({ timeout: 15000 });

    // Target the support-numbers block specifically, and TYPE (PhoneNumberInput
    // ignores a plain fill) — PK country prefixes +92 automatically.
    const supportInput = page.getByTestId('support-numbers').locator('input[type="tel"]').first();
    await supportInput.click();
    await supportInput.pressSequentially('3009990001', { delay: 20 });
    await supportInput.blur();

    await page.getByRole('button', { name: /save settings/i }).click();
    // Exact success toast — the loose /saved/ pattern also matched the Knowledge
    // card copy, hiding a failed save.
    await expect(page.getByText('Settings saved.')).toBeVisible({ timeout: 15000 });

    await expect.poll(async () => {
      const { data } = await admin().from('businesses').select('support_phones').eq('id', ctx.businessId).single();
      return data?.support_phones ?? [];
    }, { timeout: 10000 }).toContain('+923009990001');
  });
});
