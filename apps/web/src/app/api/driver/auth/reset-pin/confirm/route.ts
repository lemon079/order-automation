import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { checkPhoneVerification } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";
import {
  findActiveDriverByPhone,
  getClientIp,
  isThrottledShared,
  recordAttemptShared,
  clearAttemptsShared,
} from "@/lib/auth/driver-auth";

const confirmResetSchema = z.object({
  phone_number: z.string().trim().min(1, "Phone number is required"),
  code: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits"),
  new_pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

/**
 * POST /api/driver/auth/reset-pin/confirm
 *
 * Step 2: exchange a valid one-time code for a new PIN. The code is consumed by
 * Twilio Verify, so it cannot be replayed.
 *
 * No token is issued here — the driver signs in again with the PIN they just
 * chose. Incrementing `token_version` revokes all previously issued JWTs.
 */
export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    const parsed = confirmResetSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message ?? "Invalid request";
      return NextResponse.json({ error: firstError }, { status: 400 });
    }

    const { phone_number: rawPhone, code, new_pin: newPin } = parsed.data;
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid phone number, e.g. +92 300 1234567" },
        { status: 400 },
      );
    }

    const clientIp = getClientIp(request);

    if (
      (clientIp && (await isThrottledShared("ip-otp-check", clientIp))) ||
      (await isThrottledShared("otp-check", phone))
    ) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const driver = await findActiveDriverByPhone(phone);
    const driverKey = driver ? `driver:${driver.id}` : null;

    if (driverKey && (await isThrottledShared("otp-check", driverKey))) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    // One message for "no such driver" and "wrong code" alike: distinguishing
    // them would leak which numbers are registered.
    const invalid = NextResponse.json(
      { error: "That code is not valid. Request a new one and try again." },
      { status: 400 },
    );

    if (!driver) {
      await recordAttemptShared("otp-check", phone);
      if (clientIp) await recordAttemptShared("ip-otp-check", clientIp);
      return invalid;
    }

    const candidateTargets = Array.from(
      new Set([driver.phone_number, driver.whatsapp_number, phone].filter((v): v is string => Boolean(v))),
    );
    let approved = false;
    for (const target of candidateTargets) {
      if (await checkPhoneVerification(target, code)) {
        approved = true;
        break;
      }
    }

    if (!approved) {
      await recordAttemptShared("otp-check", phone);
      if (driverKey) await recordAttemptShared("otp-check", driverKey);
      if (clientIp) await recordAttemptShared("ip-otp-check", clientIp);
      console.warn(`[Driver PIN reset] Rejected code for driver ${driver.id}`);
      return invalid;
    }

    const pinHash = await bcrypt.hash(newPin, 10);
    const nextTokenVersion = (driver.token_version ?? 1) + 1;

    const supabase = createServiceRoleClient();
    const { error } = await supabase
      .from("drivers")
      .update({
        pin_hash: pinHash,
        token_version: nextTokenVersion,
      })
      .eq("id", driver.id);

    if (error) {
      console.error("[Driver PIN reset] Failed to update PIN:", error.message);
      return NextResponse.json(
        { error: "Could not update your PIN. Please try again." },
        { status: 500 },
      );
    }

    for (const value of new Set([phone, driver.phone_number, driver.whatsapp_number, driverKey])) {
      if (!value) continue;
      await clearAttemptsShared("pin", value);
      await clearAttemptsShared("otp-check", value);
      await clearAttemptsShared("otp-send", value);
    }

    console.log(`[Driver PIN reset] PIN updated for driver ${driver.id}`);
    return NextResponse.json({ message: "PIN updated. You can now sign in with your new PIN." });
  } catch (error) {
    console.error("[Driver PIN reset] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
