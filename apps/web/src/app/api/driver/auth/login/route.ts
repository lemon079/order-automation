import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import bcrypt from "bcryptjs";
import { signDriverToken } from "@/lib/auth/driver-jwt";

// Best-effort brute-force throttle for the 4-digit PIN (only 10k combinations).
// Keyed by phone (the attack target) with a generous threshold so a driver
// fat-fingering their PIN is never locked out. In-process only — defense in
// depth, not a hard guarantee across serverless instances.
const MAX_FAILS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const _attempts = new Map<string, { count: number; first: number }>();

function isThrottled(key: string): boolean {
  const rec = _attempts.get(key);
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) { _attempts.delete(key); return false; }
  return rec.count >= MAX_FAILS;
}
function recordFail(key: string): void {
  const rec = _attempts.get(key);
  if (!rec || Date.now() - rec.first > WINDOW_MS) _attempts.set(key, { count: 1, first: Date.now() });
  else rec.count++;
}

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

    if (isThrottled(phone_number)) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const supabase = createServiceRoleClient();

    // Query driver by phone number
    let { data: driver, error } = await supabase
      .from("drivers")
      .select("*")
      .eq("phone_number", phone_number)
      .eq("is_active", true)
      .maybeSingle();

    // Fallback: Query by WhatsApp number
    if (!driver && !error) {
      const { data: wsDriver, error: wsError } = await supabase
        .from("drivers")
        .select("*")
        .eq("whatsapp_number", phone_number)
        .eq("is_active", true)
        .maybeSingle();
      
      driver = wsDriver;
      error = wsError;
    }

    if (error) {
      console.error("[Driver Login] Database error:", error);
      return NextResponse.json(
        { error: "Internal database error" },
        { status: 500 },
      );
    }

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
      recordFail(phone_number);
      return NextResponse.json(
        { error: "Invalid PIN code" },
        { status: 401 },
      );
    }

    // Successful login clears the failure counter.
    _attempts.delete(phone_number);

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
