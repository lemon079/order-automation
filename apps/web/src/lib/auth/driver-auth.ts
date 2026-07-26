import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { normalizePhone } from "@/lib/phone";

/**
 * Shared driver-authentication helpers.
 *
 * The PIN throttle and the driver lookup used to live inside the login route.
 * PIN reset needs both — the same brute-force protection, and the same
 * phone_number-then-whatsapp_number fallback — and a second copy would drift.
 * A successful reset must also clear the login counter, or a driver who locked
 * themselves out cannot use the new PIN until the window expires.
 */

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Counters are namespaced so unrelated actions never share a budget: failing a
 * PIN must not consume a driver's OTP allowance, and vice versa.
 */
export type ThrottleScope = "pin" | "otp-send" | "otp-check";

const LIMITS: Record<ThrottleScope, number> = {
  // Generous: 10k PIN combinations, but a driver fat-fingering theirs must not
  // be locked out.
  pin: 10,
  // Tight: each send costs money and lands as an SMS on someone's phone.
  "otp-send": 3,
  "otp-check": 6,
};

const _attempts = new Map<string, { count: number; first: number }>();

const key = (scope: ThrottleScope, id: string) => `${scope}:${id}`;

export function isThrottled(scope: ThrottleScope, id: string): boolean {
  const rec = _attempts.get(key(scope, id));
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    _attempts.delete(key(scope, id));
    return false;
  }
  return rec.count >= LIMITS[scope];
}

export function recordAttempt(scope: ThrottleScope, id: string): void {
  const k = key(scope, id);
  const rec = _attempts.get(k);
  if (!rec || Date.now() - rec.first > WINDOW_MS) {
    _attempts.set(k, { count: 1, first: Date.now() });
  } else {
    rec.count++;
  }
}

export function clearAttempts(scope: ThrottleScope, id: string): void {
  _attempts.delete(key(scope, id));
}

/** Everything a driver-auth flow needs; `pin_hash` is server-only. */
export interface DriverAuthRecord {
  id: string;
  business_id: string;
  name: string;
  phone_number: string;
  whatsapp_number: string | null;
  pin_hash: string | null;
}

/**
 * Find an ACTIVE driver by either of their numbers. Drivers are created with a
 * phone number and a WhatsApp number that are usually — but not always — the
 * same, and they may sign in with whichever they remember.
 */
export async function findActiveDriverByPhone(
  phone: string,
): Promise<DriverAuthRecord | null> {
  const supabase = createServiceRoleClient();
  // Match on the canonical form as well as what was typed: numbers are stored
  // normalised, so "0300…" would otherwise miss a "+92300…" row.
  const candidates = [phone, normalizePhone(phone)].filter(
    (p, i, a): p is string => Boolean(p) && a.indexOf(p) === i,
  );

  const columns = "id, business_id, name, phone_number, whatsapp_number, pin_hash";

  for (const value of candidates) {
    const { data: byPhone } = await supabase
      .from("drivers")
      .select(columns)
      .eq("phone_number", value)
      .eq("is_active", true)
      .maybeSingle();
    if (byPhone) return byPhone as DriverAuthRecord;

    const { data: byWhatsapp } = await supabase
      .from("drivers")
      .select(columns)
      .eq("whatsapp_number", value)
      .eq("is_active", true)
      .maybeSingle();
    if (byWhatsapp) return byWhatsapp as DriverAuthRecord;
  }

  return null;
}

/** A PIN is exactly four digits — same rule the create-driver form enforces. */
export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}
