-- Supabase Seed Data
-- Creates a test Organization, Business, Products, Dev User, and Active Driver.

-- 1. Create Organization
INSERT INTO public.organizations (id, name, slug)
VALUES ('66dc6e42-b082-4027-874c-1794340848e4', 'Tasty Corp', 'tasty-corp')
ON CONFLICT (id) DO NOTHING;

-- 2. Create Business (Linked to Twilio number)
INSERT INTO public.businesses (id, organization_id, name, twilio_number, business_type, jazzcash_number)
VALUES (
  'f3a8b2c4-b082-4027-874c-1794340848e4',
  '66dc6e42-b082-4027-874c-1794340848e4',
  'Tasty Pizza Co.',
  'whatsapp:+14155238886',
  'food',
  '+923001234567'
)
ON CONFLICT (id) DO NOTHING;

-- 3. Create Catalog Products for Tasty Pizza Co.
INSERT INTO public.products (id, business_id, name, price, in_stock_quantity)
VALUES 
  ('11111111-1111-1111-1111-111111111111', 'f3a8b2c4-b082-4027-874c-1794340848e4', 'Pepperoni Pizza', 12.99, 100),
  ('22222222-2222-2222-2222-222222222222', 'f3a8b2c4-b082-4027-874c-1794340848e4', 'Margherita Pizza', 9.99, 150),
  ('33333333-3333-3333-3333-333333333333', 'f3a8b2c4-b082-4027-874c-1794340848e4', 'Garlic Bread', 4.99, 50)
ON CONFLICT (id) DO NOTHING;

-- 4. Create local dev Auth User
-- Email: dev@tastycorp.com / Password: password123
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin,
  created_at,
  updated_at,
  phone,
  phone_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '99999999-9999-9999-9999-999999999999',
  'authenticated',
  'authenticated',
  'dev@tastycorp.com',
  -- Bcrypt hash for password123
  '$2a$10$w850Xf33rXjX2l0.2W4jH.KsnXW5d4.WlyJ9.71261V1h7Jm8.Z2y',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  false,
  now(),
  now(),
  null,
  null,
  '',
  '',
  '',
  ''
) ON CONFLICT (id) DO NOTHING;

-- Link email identity so Supabase Auth password sign-in works on fresh local resets
INSERT INTO auth.identities (
  id,
  provider_id,
  user_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
) VALUES (
  '99999999-9999-9999-9999-999999999999',
  '99999999-9999-9999-9999-999999999999',
  '99999999-9999-9999-9999-999999999999',
  '{"sub":"99999999-9999-9999-9999-999999999999","email":"dev@tastycorp.com","email_verified":true,"phone_verified":false}'::jsonb,
  'email',
  now(),
  now(),
  now()
) ON CONFLICT DO NOTHING;

-- Link dev user to organization
INSERT INTO public.organization_members (organization_id, user_id, role)
VALUES ('66dc6e42-b082-4027-874c-1794340848e4', '99999999-9999-9999-9999-999999999999', 'owner')
ON CONFLICT (organization_id, user_id) DO NOTHING;

-- 5. Create active Driver
-- Phone: +15555555555 / PIN: 1234
INSERT INTO public.drivers (id, business_id, name, phone_number, whatsapp_number, pin_hash, is_active, active_order_count)
VALUES (
  '55555555-5555-5555-5555-555555555555', 
  'f3a8b2c4-b082-4027-874c-1794340848e4', 
  'Fast Delivery Dan', 
  '+15555555555', 
  '+15555555555', 
  -- Bcrypt hash of PIN "1234"
  '$2b$10$loA1S6hVeCzeQZlvMQgi3uHCxZjKJ4ihZ0kuFg/KSz90kFJg/zUTu',
  true, 
  0
)
ON CONFLICT (id) DO NOTHING;
