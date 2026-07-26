/**
 * Config + contract test for phone verification (apps/web/src/lib/twilio-verify.ts).
 *
 *   node scratch/test-twilio-verify.mjs            # read-only checks, no SMS sent
 *   node scratch/test-twilio-verify.mjs --send=+923001234567   # actually send one code (live mode only)
 *
 * Read-only checks:
 *   - Twilio account creds (shared with Verify) are valid and the account is active.
 *   - Reports the active mode: DEV BYPASS (SKIP_PHONE_VERIFICATION) vs LIVE Verify.
 *   - In LIVE mode, fetches the Verify Service to prove the SID is reachable.
 *   - Mirrors the wrapper's bypass rule (any 6-digit code is accepted in dev).
 *
 * This does NOT import twilio-verify.ts directly — that module is server-only
 * (imports `server-only` and uses the `@/` path alias). It exercises the same
 * Twilio REST endpoints and the same documented rules instead.
 */
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

let passed = 0, failed = 0;
function ok(label, cond) {
  if (cond) { passed++; console.log(`✓ ${label}`); }
  else { failed++; console.error(`✗ ${label}`); }
}

const SID = process.env.TWILIO_ACCOUNT_SID;
const TOKEN = process.env.TWILIO_AUTH_TOKEN;
const VERIFY_SID = process.env.TWILIO_VERIFY_SERVICE_SID;
const bypass = process.env.SKIP_PHONE_VERIFICATION === 'true';
const auth = 'Basic ' + Buffer.from(`${SID}:${TOKEN}`).toString('base64');

ok('TWILIO_ACCOUNT_SID present', Boolean(SID));
ok('TWILIO_AUTH_TOKEN present', Boolean(TOKEN));

// Shared creds: the account Verify runs under must be live.
try {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${SID}.json`, {
    headers: { Authorization: auth },
  });
  const body = await res.json();
  ok('account creds valid (HTTP 200)', res.status === 200);
  ok('account is active', body.status === 'active');
} catch (err) {
  failed++;
  console.error('✗ account check threw:', err.message);
}

// Mode: dev bypass vs live Verify service.
console.log(`\n── mode: ${bypass ? 'DEV BYPASS (SKIP_PHONE_VERIFICATION=true)' : 'LIVE (Twilio Verify)'} ──`);

if (bypass) {
  // Mirrors checkPhoneVerification()'s bypass branch: accept any 6 digits.
  const accepts = (code) => /^\d{6}$/.test(code.trim());
  ok('bypass accepts a 6-digit code', accepts('123456') === true);
  ok('bypass rejects a 5-digit code', accepts('12345') === false);
  ok('bypass rejects non-numeric', accepts('12ab56') === false);
  console.log('  (set TWILIO_VERIFY_SERVICE_SID + SKIP_PHONE_VERIFICATION=false for real codes)');
} else {
  ok('TWILIO_VERIFY_SERVICE_SID present', Boolean(VERIFY_SID));
  ok('Verify SID looks like a "VA…" service', /^VA[0-9a-f]{32}$/i.test(VERIFY_SID ?? ''));
  if (VERIFY_SID) {
    try {
      const res = await fetch(`https://verify.twilio.com/v2/Services/${VERIFY_SID}`, {
        headers: { Authorization: auth },
      });
      const body = await res.json();
      ok('Verify service reachable (HTTP 200)', res.status === 200);
      ok('Verify service has a friendly name', Boolean(body.friendly_name));
    } catch (err) {
      failed++;
      console.error('✗ verify service check threw:', err.message);
    }
  }
}

// Optional: actually send a code (costs an SMS; live mode only).
const sendArg = process.argv.find((a) => a.startsWith('--send='));
if (sendArg) {
  const to = sendArg.slice('--send='.length);
  if (bypass) {
    console.log(`\n(skipped --send: dev bypass is on, no real SMS is sent)`);
  } else if (VERIFY_SID) {
    console.log(`\n→ sending a real verification code to ${to} …`);
    const res = await fetch(`https://verify.twilio.com/v2/Services/${VERIFY_SID}/Verifications`, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, Channel: 'sms' }),
    });
    const body = await res.json();
    ok('verification started', res.status === 201 && body.status === 'pending');
    console.log('  check your phone; verify the code in the onboarding UI.');
  }
}

console.log(`\ntwilio-verify: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
