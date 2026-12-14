import { NextRequest, NextResponse } from "next/server";
import { startPhoneVerification, type VerifyChannel } from "@/lib/twilio-verify";
import { normalizePhone } from "@/lib/phone";
import {
  findActiveDriverByPhone,
  getClientIp,
  isThrottledShared,
  recordAttemptShared,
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
    const rawChannel = body?.channel;
    const channel: VerifyChannel =
      rawChannel === undefined ? "sms" : rawChannel;

    if (channel !== "sms" && channel !== "whatsapp") {
      return NextResponse.json(
        { error: "Unsupported verification channel" },
        { status: 400 },
      );
    }

    if (!rawPhone.trim()) {
      return NextResponse.json(
        { error: "Phone number is required" },
        { status: 400 },
      );
    }

    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid phone number, e.g. +92 300 1234567" },
        { status: 400 },
      );
    }

    const clientIp = getClientIp(request);

    // Cap per-IP and per-phone before lookup so rejected attempts never leak membership.
    if (
      (clientIp && (await isThrottledShared("ip-otp-send", clientIp))) ||
      (await isThrottledShared("otp-send", phone))
    ) {
      return NextResponse.json(
        { error: "Too many codes requested. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }
    await recordAttemptShared("otp-send", phone);
    if (clientIp) await recordAttemptShared("ip-otp-send", clientIp);

    const driver = await findActiveDriverByPhone(phone);
    if (!driver) {
      console.warn("[Driver PIN reset] No eligible driver found; returning generic response.");
      return genericOk;
    }

    const driverKey = `driver:${driver.id}`;
    if (await isThrottledShared("otp-send", driverKey)) {
      return NextResponse.json(
        { error: "Too many codes requested. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }
    await recordAttemptShared("otp-send", driverKey);

    // Send to the number actually on file, not the string that was typed.
    const target =
      channel === "whatsapp"
        ? driver.whatsapp_number || driver.phone_number || phone
        : driver.phone_number || phone;
    const res = await startPhoneVerification(target, channel);
    if (!res.ok) {
      console.error(`[Driver PIN reset] Failed to start verification for driver ${driver.id}:`, res.error);
      return genericOk;
    }

    console.log(`[Driver PIN reset] Verification started for driver ${driver.id}`);
    return genericOk;
  } catch (error) {
    console.error("[Driver PIN reset] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
