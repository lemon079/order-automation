import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { checkPhoneVerification } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";
import {
  findActiveDriverByPhone,
  isValidPin,
  isThrottled,
  recordAttempt,
  clearAttempts,
} from "@/lib/auth/driver-auth";

/**
 * POST /api/driver/auth/reset-pin/confirm
 *
 * Step 2: exchange a valid one-time code for a new PIN. The code is consumed by
 * Twilio Verify, so it cannot be replayed.
 *
 * No token is issued here — the driver signs in again with the PIN they just
 * chose. That keeps this endpoint incapable of minting a session, so a flaw in
 * it cannot hand out access directly.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawPhone = typeof body?.phone_number === "string" ? body.phone_number : "";
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const newPin = body?.new_pin;

    if (!rawPhone.trim() || !code) {
      return NextResponse.json(
        { error: "Phone number and code are required" },
        { status: 400 },
      );
    }

    // Validate the new PIN before spending the verification code, so a typo in
    // the PIN does not burn a code the driver then has to re-request.
    if (!isValidPin(newPin)) {
      return NextResponse.json(
        { error: "PIN must be exactly 4 digits" },
        { status: 400 },
      );
    }

    const phone = normalizePhone(rawPhone) ?? rawPhone.trim();

    if (isThrottled("otp-check", phone)) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const driver = await findActiveDriverByPhone(phone);

    // One message for "no such driver" and "wrong code" alike: distinguishing
    // them would leak which numbers are registered.
    const invalid = NextResponse.json(
      { error: "That code is not valid. Request a new one and try again." },
      { status: 400 },
    );

    if (!driver) {
      recordAttempt("otp-check", phone);
      return invalid;
    }

    const approved = await checkPhoneVerification(driver.phone_number || phone, code);
    if (!approved) {
      recordAttempt("otp-check", phone);
      console.warn(`[Driver PIN reset] Rejected code for driver ${driver.id}`);
      return invalid;
    }

    const supabase = createServiceRoleClient();
    const { error } = await supabase
      .from("drivers")
      .update({ pin_hash: bcrypt.hashSync(newPin, 10) })
      .eq("id", driver.id);

    if (error) {
      console.error("[Driver PIN reset] Failed to update PIN:", error.message);
      return NextResponse.json(
        { error: "Could not update your PIN. Please try again." },
        { status: 500 },
      );
    }

    // Clear every counter for this number. Without this a driver who locked
    // themselves out by guessing stays locked out even with the correct new PIN.
    for (const value of new Set([phone, driver.phone_number, driver.whatsapp_number])) {
      if (!value) continue;
      clearAttempts("pin", value);
      clearAttempts("otp-check", value);
      clearAttempts("otp-send", value);
    }

    console.log(`[Driver PIN reset] PIN updated for driver ${driver.id}`);
    return NextResponse.json({ message: "PIN updated. You can now sign in with your new PIN." });
  } catch (error) {
    console.error("[Driver PIN reset] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
