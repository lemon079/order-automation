-- Business phone numbers are verified per-business (not per-organization) via a
-- one-time code sent with Twilio Verify during onboarding. An organization can
-- own several businesses, each with its own number, so ownership is proven on
-- the business row rather than on the owner's auth identity.
alter table public.businesses
  add column if not exists phone_verified boolean not null default false;

comment on column public.businesses.phone_verified is
  'True once this business''s phone was confirmed via OTP (Twilio Verify) during onboarding.';
