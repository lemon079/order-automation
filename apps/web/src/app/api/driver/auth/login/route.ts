import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { signDriverToken } from "@/lib/auth/driver-jwt";
import {
  findActiveDriverByPhone,
  isThrottled,
  recordAttempt,
  clearAttempts,
} from "@/lib/auth/driver-auth";

// The brute-force throttle and the driver lookup now live in lib/auth/driver-auth
// so the PIN-reset routes share them — in particular, a successful reset must be
// able to clear this counter, or a locked-out driver cannot use their new PIN.

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { phone_number, pin } = body;

    if (!phone_number || !pin) {
      return NextResponse.json(
        { error: "Phone number and PIN are required" },
        { status: 400 },
      );
    }

    if (isThrottled("pin", phone_number)) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const driver = await findActiveDriverByPhone(phone_number);

    if (!driver) {
      return NextResponse.json(
        { error: "Driver not found or is currently inactive" },
        { status: 404 },
      );
    }

    if (!driver.pin_hash) {
      return NextResponse.json(
        { error: "Driver does not have a PIN configured" },
        { status: 400 },
      );
    }

    // Verify 4-digit PIN against bcrypt hash
    const isPinValid = bcrypt.compareSync(pin, driver.pin_hash);
    if (!isPinValid) {
      recordAttempt("pin", phone_number);
      return NextResponse.json(
        { error: "Invalid PIN code" },
        { status: 401 },
      );
    }

    // Successful login clears the failure counter.
    clearAttempts("pin", phone_number);

    // Sign the driver JWT token
    const token = await signDriverToken({
      driverId: driver.id,
      businessId: driver.business_id,
      name: driver.name,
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
