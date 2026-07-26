import { NextRequest, NextResponse } from "next/server";
import { startPhoneVerification } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";
import {
  findActiveDriverByPhone,
  isThrottled,
  recordAttempt,
} from "@/lib/auth/driver-auth";

/**
 * POST /api/driver/auth/reset-pin/start
 *
 * Step 1 of "I forgot my PIN": text a one-time code to the driver's own number.
 * Ownership of the phone is the only credential a driver who has forgotten their
 * PIN still has, which is why this proves it rather than asking the owner.
 *
 * The response is deliberately IDENTICAL whether or not the number belongs to a
 * driver — otherwise this becomes an oracle for which numbers are registered.
 */
export async function POST(request: NextRequest) {
  // Same wording on every path, so timing is the only signal left and content
  // reveals nothing.
  const genericOk = NextResponse.json({
    message: "If that number belongs to a driver, a code has been sent to it.",
  });

  try {
    const body = await request.json().catch(() => ({}));
    const rawPhone = typeof body?.phone_number === "string" ? body.phone_number : "";

    if (!rawPhone.trim()) {
      return NextResponse.json(
        { error: "Phone number is required" },
        { status: 400 },
      );
    }

    // Throttle on the canonical number so "0300…" and "+92300…" share a budget.
    const phone = normalizePhone(rawPhone) ?? rawPhone.trim();

    // Each send costs money and rings a real phone, so cap it — and cap it
    // before the lookup, so a rejected attempt is not a membership signal.
    if (isThrottled("otp-send", phone)) {
      return NextResponse.json(
        { error: "Too many codes requested. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }
    recordAttempt("otp-send", phone);

    const driver = await findActiveDriverByPhone(phone);
    if (!driver) {
      console.warn(`[Driver PIN reset] No active driver for ${phone}; returning generic response.`);
      return genericOk;
    }

    // Send to the number actually on file, not the string that was typed.
    const target = driver.phone_number || phone;
    const sid = await startPhoneVerification(target);
    if (!sid) {
      console.error(`[Driver PIN reset] Failed to start verification for driver ${driver.id}`);
      return NextResponse.json(
        { error: "Could not send the code right now. Please try again shortly." },
        { status: 502 },
      );
    }

    console.log(`[Driver PIN reset] Verification started for driver ${driver.id}`);
    return genericOk;
  } catch (error) {
    console.error("[Driver PIN reset] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
