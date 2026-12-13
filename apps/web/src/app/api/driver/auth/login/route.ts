import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signDriverToken } from "@/lib/auth/driver-jwt";
import { normalizePhone } from "@/lib/phone";
import {
  findActiveDriverByPhone,
  isThrottledShared,
  recordAttemptShared,
  clearAttemptsShared,
} from "@/lib/auth/driver-auth";

const loginSchema = z.object({
  phone_number: z.string().trim().min(1, "Phone number is required"),
  pin: z.string().min(1, "PIN is required"),
});

// Uniform failure response prevents phone-number enumeration and PIN-presence leaks.
const INVALID_CREDENTIALS = { error: "Invalid phone number or PIN" };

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

    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Phone number and PIN are required" },
        { status: 400 },
      );
    }

    const { phone_number, pin } = parsed.data;
    const throttlePhone = normalizePhone(phone_number) ?? phone_number;

    if (await isThrottledShared("pin", throttlePhone)) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const driver = await findActiveDriverByPhone(phone_number);

    if (!driver || !driver.pin_hash) {
      await recordAttemptShared("pin", throttlePhone);
      return NextResponse.json(INVALID_CREDENTIALS, { status: 401 });
    }

    const isPinValid = await bcrypt.compare(pin, driver.pin_hash);
    if (!isPinValid) {
      await recordAttemptShared("pin", throttlePhone);
      return NextResponse.json(INVALID_CREDENTIALS, { status: 401 });
    }

    await clearAttemptsShared("pin", throttlePhone);

    const token = await signDriverToken({
      driverId: driver.id,
      businessId: driver.business_id,
      name: driver.name,
      tokenVersion: driver.token_version ?? 1,
    });

    return NextResponse.json({
      token,
      driver: {
        id: driver.id,
        name: driver.name,
        phone_number: driver.phone_number,
        whatsapp_number: driver.whatsapp_number,
      },
    });
  } catch (error) {
    console.error("[Driver Login] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
