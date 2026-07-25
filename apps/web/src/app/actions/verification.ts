"use server";

import { createClient } from "@repo/shared/supabase/server";
import { startPhoneVerification, type VerifyChannel } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";

/**
 * Send a one-time verification code to a business phone number.
 *
 * Auth-gated so it can't be used as an open SMS relay. The matching "check"
 * step is folded into `createOrganization` (and future add-business actions) so
 * the single-use code is consumed exactly once, server-side, at the moment the
 * business row is written — a client can't fake a verified number.
 */
export async function startBusinessPhoneVerification(
  phone: string,
  channel: VerifyChannel = "sms",
): Promise<{ ok: boolean; message?: string }> {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return { ok: false, message: "You must be signed in." };

  const e164 = normalizePhone(phone);
  if (!e164) {
    return { ok: false, message: "Enter a valid phone number, e.g. +92 300 1234567." };
  }

  const error = await startPhoneVerification(e164, channel);
  return error ? { ok: false, message: error } : { ok: true };
}
