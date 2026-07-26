import 'server-only';
import twilio from 'twilio';
import { normalizePhone } from '@/lib/phone';

/**
 * Per-business phone verification via Twilio Verify.
 *
 * This is deliberately NOT Supabase's `auth.updateUser({ phone })` flow: that
 * binds a single phone to the signed-in user's identity, but one owner (or org)
 * can run several businesses, each with its own number. Twilio Verify checks an
 * arbitrary number without touching the auth session, so every business can be
 * verified independently. The result is recorded on `businesses.phone_verified`.
 *
 * Requires TWILIO_VERIFY_SERVICE_SID (a "VA…" Verify Service, created once in the
 * Twilio Console) plus the usual TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN.
 */

/**
 * Local escape hatch: with SKIP_PHONE_VERIFICATION=true (never honored in
 * production) sending is a no-op and any 6-digit code is accepted, so onboarding
 * can be exercised before a Verify Service exists. Fails closed in production.
 */
function bypassEnabled(): boolean {
  return (
    process.env.SKIP_PHONE_VERIFICATION === 'true' &&
    process.env.NODE_ENV !== 'production'
  );
}

let _client: ReturnType<typeof twilio> | null = null;
function getClient() {
  if (!_client) {
    _client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }
  return _client;
}

function serviceSid(): string {
  const sid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!sid) {
    throw new Error(
      'TWILIO_VERIFY_SERVICE_SID is not set. Create a Verify Service in the Twilio Console, ' +
        'or set SKIP_PHONE_VERIFICATION=true for local development.',
    );
  }
  return sid;
}

export type VerifyChannel = 'sms' | 'whatsapp';

/** Send a one-time code to `phone`. Returns null on success, or an error message. */
export async function startPhoneVerification(
  phone: string,
  channel: VerifyChannel = 'sms',
): Promise<string | null> {
  const e164 = normalizePhone(phone);
  if (!e164) return 'That phone number is not valid.';

  if (bypassEnabled()) return null;

  try {
    await getClient()
      .verify.v2.services(serviceSid())
      .verifications.create({ to: e164, channel });
    return null;
  } catch (err) {
    console.error('[verify] start failed:', err);
    return err instanceof Error ? err.message : 'Failed to send verification code.';
  }
}

/** Check a code. Returns true only when Twilio reports the code as approved. */
export async function checkPhoneVerification(phone: string, code: string): Promise<boolean> {
  const e164 = normalizePhone(phone);
  if (!e164) return false;

  // Accept any well-formed 6-digit code when the bypass is on (dev only).
  if (bypassEnabled()) return /^\d{6}$/.test(code.trim());

  try {
    const result = await getClient()
      .verify.v2.services(serviceSid())
      .verificationChecks.create({ to: e164, code: code.trim() });
    return result.status === 'approved';
  } catch (err) {
    // A consumed/expired code raises a 404 rather than returning "denied".
    console.error('[verify] check failed:', err);
    return false;
  }
}
