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
    process.env.NODE_ENV !== 'production' &&
    process.env.VERCEL_ENV !== 'production' &&
    process.env.VERCEL_ENV !== 'preview'
  );
}

const OTP_CODE_RE = /^\d{6}$/;

export function isValidOtpCode(code: unknown): code is string {
  return typeof code === 'string' && OTP_CODE_RE.test(code.trim());
}

let _client: ReturnType<typeof twilio> | null = null;
function getClient(): ReturnType<typeof twilio> | null {
  if (!_client) {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    if (!sid || !token) {
      console.error('[verify] TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN is missing.');
      return null;
    }
    _client = twilio(sid, token);
  }
  return _client;
}

function serviceSid(): string | null {
  const sid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  if (!sid) {
    console.error(
      '[verify] TWILIO_VERIFY_SERVICE_SID is not set. Create a Verify Service in the Twilio Console, ' +
        'or set SKIP_PHONE_VERIFICATION=true for local development.',
    );
    return null;
  }
  return sid;
}

export type VerifyChannel = 'sms' | 'whatsapp';

export type StartPhoneVerificationResult =
  | { ok: true }
  | { ok: false; error: string };

function isVerifyChannel(channel: unknown): channel is VerifyChannel {
  return channel === 'sms' || channel === 'whatsapp';
}

/** Send a one-time code to `phone`. Returns `{ ok: true }` or `{ ok: false, error }`. */
export async function startPhoneVerification(
  phone: string,
  channel: VerifyChannel = 'sms',
): Promise<StartPhoneVerificationResult> {
  if (!isVerifyChannel(channel)) {
    return { ok: false, error: 'Unsupported verification channel.' };
  }

  const e164 = normalizePhone(phone);
  if (!e164) {
    return { ok: false, error: 'That phone number is not valid.' };
  }

  if (bypassEnabled()) return { ok: true };

  const sid = serviceSid();
  const client = getClient();
  if (!sid || !client) {
    return { ok: false, error: 'Phone verification is temporarily unavailable.' };
  }

  try {
    await client.verify.v2
      .services(sid)
      .verifications.create({ to: e164, channel });
    return { ok: true };
  } catch (err) {
    console.error('[verify] start failed:', err);
    return { ok: false, error: 'Failed to send verification code. Please try again shortly.' };
  }
}

/** Check a code. Returns true only when Twilio reports the code as approved. */
export async function checkPhoneVerification(phone: string, code: string): Promise<boolean> {
  const e164 = normalizePhone(phone);
  if (!e164) return false;

  if (!isValidOtpCode(code)) return false;
  const trimmedCode = code.trim();

  // Accept any well-formed 6-digit code when the bypass is on (dev only).
  if (bypassEnabled()) return true;

  const sid = serviceSid();
  const client = getClient();
  if (!sid || !client) return false;

  try {
    const result = await client.verify.v2
      .services(sid)
      .verificationChecks.create({ to: e164, code: trimmedCode });
    return result.status === 'approved';
  } catch (err) {
    // A consumed/expired code raises a 404 rather than returning "denied".
    console.error('[verify] check failed:', err);
    return false;
  }
}
