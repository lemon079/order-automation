# Business Onboarding

_Last updated: 2026-07-25_

How a business owner goes from "signed up" to "taking WhatsApp orders". For the
current dev setup this is **one organization with one business**; the multi-tenant
version is described in [`twilio-multi-tenant.md`](./twilio-multi-tenant.md).

## The flow

```
1. Sign in  → apps/web/src/app/(auth)/signin/page.tsx
     - Continue with Google (OAuth) or email + password → Supabase Auth
     - /callback exchanges the code and routes to onboarding or the dashboard
2. Onboarding form  → apps/web/src/app/(root)/onboarding/page.tsx
     - business phone number, name, address, type  →  SEND OTP (Twilio Verify)
     - enter 6-digit code
     - drivers (name, phone, PIN)
3. createOrganization(name, phone, address, type, code)  → actions/organizations.ts
     - verifies `code` against Twilio Verify (server-side, single-use)
     - inserts organizations + organization_members(owner) + businesses
     - businesses.phone_verified = true; twilio_number starts "whatsapp:+pending-<orgid>"
4. Connect the WhatsApp number
     - dev: the shared Twilio Sandbox number (+14155238886)
     - prod: an approved WhatsApp sender, set in Settings → Business
5. Ready — a customer messages that number and the agent takes the order
```

**Identity vs. phone are separate layers.** Google OAuth (or email) answers
*who the user is* — it never touches a phone. The business phone is verified
independently, per business, with Twilio Verify (below). This matters because
one owner/org can run several businesses, each with its own number.

The business is created immediately with a **placeholder** `twilio_number`
(`whatsapp:+pending-…`) so onboarding never blocks on Twilio. The real number is
attached afterwards in Settings (`updateBusinessSettings`), where it must be
unique across businesses — that column is how the inbound webhook routes a
message to the right tenant.

## Phone numbers: two separate questions

When we say "validate the phone number" we're actually asking two things, and
they need completely different mechanisms.

### 1. Is it well-formed? (format)

A pure string check: right digits, right shape. This is all any offline check
can do. It catches a missing digit or a stray letter, but **not** a number the
owner mistyped into some *other* valid number.

- **Client:** the `PhoneNumberInput` component (`react-phone-number-input`,
  built on libphonenumber-js) formats as the owner types and emits E.164.
- **Server:** [`apps/web/src/lib/phone.ts`](../apps/web/src/lib/phone.ts) is the
  backstop. `normalizePhone()` coerces the common Pakistani spellings
  (`0300…`, `300…`, `92300…`, `+92 300 …`) to one canonical E.164 form and
  returns `null` for anything malformed. It's enforced in:
  - `createOrganization` — owner's business phone
  - `updateBusinessSettings` — JazzCash number (`isValidPkMobile`) and the
    WhatsApp number (`toWhatsAppAddress`)
  - `createDriverAction` / `createDriversBulkAction` — driver phones

  Server-side validation matters because the client component isn't the only
  door: the WhatsApp agent, CSV import, and the raw API all write phone numbers
  without ever rendering that input.

**Why canonicalize, not just check:** a driver is looked up by their number when
they message the bot, and `twilio_number` is `UNIQUE`. If we stored `0300…` in
one place and `+92300…` in another they'd read as two different people/rows.
Normalizing on the way in makes every comparison trivial.

### 2. Does the owner actually own it? (ownership) — **implemented (Twilio Verify)**

The important one — and it **cannot** be answered from the string. The only way
to know the owner typed *their* number is to send a one-time code to it and have
them read it back.

We use **Twilio Verify**, *not* Supabase's `auth.updateUser({ phone })` flow. The
Supabase flow binds a single phone to the signed-in user's identity, but one
owner can run several businesses, each with its own number — so ownership is
proven **per business** and recorded on `businesses.phone_verified`, decoupled
from the auth session.

```
sendOtp()  → startBusinessPhoneVerification(phone)   // actions/verification.ts → Twilio Verify
           → Twilio texts a 6-digit code
submit     → createOrganization(name, phone, address, type, code)   // actions/organizations.ts
           → checkPhoneVerification(phone, code)      // server-side, single-use
           → business written with phone_verified = true   (only if approved)
```

The organization/business is created **only after** `checkPhoneVerification`
approves the code. The check runs server-side inside `createOrganization` and
consumes the single-use code, so a client can't fake a verified number.
`businesses.phone` stores the canonical E.164 value; `businesses.phone_verified`
records that it was confirmed.

Wrapper: [`apps/web/src/lib/twilio-verify.ts`](../apps/web/src/lib/twilio-verify.ts)
(`startPhoneVerification` / `checkPhoneVerification`).

**Required config** — reuse the Twilio account that owns your WhatsApp sender:

1. Twilio Console → **Verify → Services → Create** → copy the Service SID (`VA…`).
2. Set it in `.env.local`:
   ```
   TWILIO_VERIFY_SERVICE_SID=VA................................
   SKIP_PHONE_VERIFICATION=false
   ```
3. `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` are already set (shared with the webhook).

**Dev bypass:** while `TWILIO_VERIFY_SERVICE_SID` is empty, set
`SKIP_PHONE_VERIFICATION=true` (the default in `.env.local`). Sending is a no-op
and **any 6-digit code** is accepted, so onboarding works before you create a
Verify Service. The bypass is ignored when `NODE_ENV === 'production'`.

> Channel: Twilio Verify can send over **SMS** (default) or **WhatsApp** — pass
> `channel: 'whatsapp'` to `startBusinessPhoneVerification`. WhatsApp needs an
> approved authentication template registered with Twilio/Meta first.

> Note: connecting the *business* WhatsApp sender is itself a form of ownership
> proof for that number — you can only receive a customer's messages on a number
> you control in Twilio. This OTP step covers the number the owner types.
> **Driver** numbers are still format-validated only (see `TODO.md`).

## Tests

Standalone scripts in `scratch/` (run from the repo root):

```bash
node --experimental-strip-types scratch/test-phone.mjs   # phone.ts unit tests (real source)
node scratch/test-onboarding-db.mjs                       # phone_verified schema + inserts (live DB)
node scratch/test-twilio-verify.mjs                       # Verify config/creds, read-only (no SMS)
```

`test-twilio-verify.mjs --send=+92300...` will send one real code (live mode only).
