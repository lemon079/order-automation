"use server";

import { createClient } from "@repo/shared/supabase/server";
import { startPhoneVerification, type VerifyChannel } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";
import { isThrottledShared, recordAttemptShared } from "@/lib/auth/driver-auth";

/**
 * Send a one-time verification code to a business phone number.
 *
 * Auth-gated and rate-limited per user and per phone so it can't be abused as
 * an SMS relay. The matching "check" step runs server-side when the business
 * phone is written.
 */
export async function startBusinessPhoneVerification(
  phone: string,
  channel: VerifyChannel = "sms",
): Promise<{ ok: boolean; message?: string }> {
  if (channel !== "sms" && channel !== "whatsapp") {
    return { ok: false, message: "Unsupported verification channel." };
  }

  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return { ok: false, message: "You must be signed in." };

  const e164 = normalizePhone(phone);
  if (!e164) {
    return { ok: false, message: "Enter a valid phone number, e.g. +92 300 1234567." };
  }

  const userKey = `user:${user.id}`;
  if ((await isThrottledShared("otp-send", userKey)) || (await isThrottledShared("otp-send", e164))) {
    return {
      ok: false,
      message: "Too many verification codes requested. Please wait a few minutes and try again.",
    };
  }
  await Promise.all([
    recordAttemptShared("otp-send", userKey),
    recordAttemptShared("otp-send", e164),
  ]);

  const result = await startPhoneVerification(e164, channel);
  return result.ok ? { ok: true } : { ok: false, message: result.error };
}
