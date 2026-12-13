import { test as setup } from '@playwright/test';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

// Load env vars
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

const authFile = path.join(__dirname, '../playwright/.auth/user.json');

setup('authenticate & seed DB', async ({ page }) => {
  const email = process.env.TEST_USER_EMAIL || 'test@example.com';
  const password = process.env.TEST_USER_PASSWORD || 'password123';
  const driverPhone = process.env.TEST_DRIVER_PHONE || '+923001111111';
  const driverPin = process.env.TEST_DRIVER_PIN || '1234';

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Missing Supabase credentials in .env.local for global setup");
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  console.log('--- Setting up Test Data in Supabase ---');
  
  // 1. Create or ensure Test User exists
  let userId: string;
  let existingUsers: { users: import('@supabase/supabase-js').User[] } | undefined;
  let listError: Error | null = null;
  
  // Retry mechanism for flaky network
  for (let i = 0; i < 3; i++) {
    const res = await supabase.auth.admin.listUsers();
    existingUsers = res.data;
    listError = res.error;
    if (!listError) break;
    console.log(`listUsers failed, retrying... (${i + 1}/3)`);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  if (listError) throw listError;

  const testUser = existingUsers?.users.find(u => u.email === email);
  if (testUser) {
    userId = testUser.id;
    console.log(`Test user already exists: ${userId}. Updating password...`);
    await supabase.auth.admin.updateUserById(userId, { password, email_confirm: true });
  } else {
    console.log('Creating new test user...');
    const { data: newUser, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createError) throw createError;
    userId = newUser.user.id;
  }

  // 2. Create or ensure Organization exists
  let orgId: string;
  const { data: existingOrgs, error: orgError } = await supabase
    .from('organizations')
    .select('*')
    .eq('name', 'E2E Test Organization')
    .maybeSingle();
  if (orgError) throw orgError;

  if (existingOrgs) {
    orgId = existingOrgs.id;
  } else {
    console.log('Creating new test organization...');
    const { data: newOrg, error } = await supabase
      .from('organizations')
      .insert({ name: 'E2E Test Organization', slug: 'e2e-test-org' })
      .select()
      .single();
    if (error) throw error;
    orgId = newOrg.id;
  }

  // 3. Link user to organization
  const { data: memberStatus } = await supabase
    .from('organization_members')
    .select('*')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .maybeSingle();
    
  if (!memberStatus) {
    console.log('Adding user to organization...');
    await supabase.from('organization_members').insert({
      user_id: userId,
      organization_id: orgId,
      role: 'owner'
    });
  }

  // 4. Create or ensure Business exists
  let businessId: string;
  const { data: existingBusiness } = await supabase
    .from('businesses')
    .select('*')
    .eq('organization_id', orgId)
    .maybeSingle();

  if (existingBusiness) {
    businessId = existingBusiness.id;
  } else {
    console.log('Creating new test business...');
    const { data: newBusiness, error } = await supabase
      .from('businesses')
      .insert({
        organization_id: orgId,
        name: 'E2E Test Business',
        business_type: 'food',
        twilio_number: '+1E2E' + Math.floor(Math.random() * 1000000)
      })
      .select()
      .single();
    if (error) throw error;
    businessId = newBusiness.id;
  }

  // 5. Create or ensure Driver exists
  const { data: existingDriver } = await supabase
    .from('drivers')
    .select('*')
    .eq('phone_number', driverPhone)
    .maybeSingle();

  if (!existingDriver) {
    console.log('Creating new test driver...');
    const pinHash = bcrypt.hashSync(driverPin, 10);
    await supabase.from('drivers').insert({
      business_id: businessId,
      name: 'E2E Test Driver',
      phone_number: driverPhone,
      whatsapp_number: driverPhone,
      is_active: true,
      pin_hash: pinHash
    });
  } else if (existingDriver.business_id !== businessId) {
    console.log('Updating test driver business_id...');
    await supabase.from('drivers').update({ business_id: businessId, is_active: true }).eq('id', existingDriver.id);
  }

  console.log('--- Test Data Setup Complete ---');

  // Login via UI
  console.log(`Authenticating as ${email} in UI...`);
  await page.goto('/signin');
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');

  // After sign-in the app routes to the business picker (/businesses) when the
  // user already has a business, or /onboarding otherwise — never straight to a
  // dashboard URL. Wait until we've left /signin onto any signed-in surface.
  try {
    await page.waitForURL(/\/(businesses|onboarding|org)\b/, { timeout: 30000 });
  } catch (error) {
    console.error("Timeout! Current URL:", page.url());
    console.error("Page text:", await page.locator('body').innerText());
    throw error;
  }

  // Save authentication state
  await page.context().storageState({ path: authFile });
});
