import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { normalizePhone } from "@/lib/phone";
import { verifyDriverToken } from "@/lib/auth/driver-jwt";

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
const MAX_THROTTLE_BUCKETS = 10_000;

/**
 * Counters are namespaced so unrelated actions never share a budget: failing a
 * PIN must not consume a driver's OTP allowance, and vice versa.
 */
export type ThrottleScope =
  | "pin"
  | "otp-send"
  | "otp-check"
  | "ip-pin"
  | "ip-otp-send"
  | "ip-otp-check"
  | "agent-order"
  | "wa-inbound";

const LIMITS: Record<ThrottleScope, number> = {
  // Generous: 10k PIN combinations, but a driver fat-fingering theirs must not
  // be locked out.
  pin: 10,
  // Tight: each send costs money and lands as an SMS on someone's phone.
  "otp-send": 3,
  "otp-check": 6,
  // Per-IP caps stop SMS pumping and cross-account PIN spraying from one host.
  "ip-pin": 30,
  "ip-otp-send": 10,
  "ip-otp-check": 20,
  // Agent abuse caps per (business, customer) within 15 minutes.
  "agent-order": 3,
  "wa-inbound": 25,
};

// Constant-time dummy bcrypt cost-10 hash for unknown driver logins.
export const DUMMY_PIN_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8h7xN1fC6uQ1uL5b7j3Q3n7k6rK5yW";

export function getClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return null;
}

const _attempts = new Map<string, { count: number; first: number }>();

function normalizeThrottleKey(id: string): string {
  return normalizePhone(id) ?? id.trim();
}

const key = (scope: ThrottleScope, id: string) =>
  `${scope}:${normalizeThrottleKey(id)}`;

function pruneExpired(now: number): void {
  for (const [k, rec] of _attempts) {
    if (now - rec.first > WINDOW_MS) {
      _attempts.delete(k);
    }
  }
}

export function isThrottled(scope: ThrottleScope, id: string): boolean {
  const k = key(scope, id);
  const rec = _attempts.get(k);
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    _attempts.delete(k);
    return false;
  }
  return rec.count >= LIMITS[scope];
}

export function recordAttempt(scope: ThrottleScope, id: string): void {
  const k = key(scope, id);
  const now = Date.now();
  const rec = _attempts.get(k);
  if (!rec || now - rec.first > WINDOW_MS) {
    if (!rec && _attempts.size >= MAX_THROTTLE_BUCKETS) {
      pruneExpired(now);
      if (_attempts.size >= MAX_THROTTLE_BUCKETS) {
        const oldest = _attempts.keys().next().value;
        if (oldest !== undefined) {
          _attempts.delete(oldest);
        }
      }
    }
    _attempts.set(k, { count: 1, first: now });
  } else {
    rec.count++;
  }
}

export function clearAttempts(scope: ThrottleScope, id: string): void {
  _attempts.delete(key(scope, id));
}

const WINDOW_SECONDS = Math.floor(WINDOW_MS / 1000);

function hasServiceRoleEnv(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      process.env.SUPABASE_SERVICE_KEY,
  );
}

/**
 * Shared Postgres-backed rate limit check across serverless instances,
 * falling back to the process-local map when service credentials or RPCs are unavailable.
 */
export async function isThrottledShared(
  scope: ThrottleScope,
  id: string,
): Promise<boolean> {
  if (!hasServiceRoleEnv()) return isThrottled(scope, id);
  try {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase.rpc("is_rate_limited", {
      p_bucket_key: key(scope, id),
      p_limit: LIMITS[scope],
      p_window_seconds: WINDOW_SECONDS,
    });
    if (error || typeof data !== "boolean") return isThrottled(scope, id);
    return data;
  } catch {
    return isThrottled(scope, id);
  }
}

export async function recordAttemptShared(
  scope: ThrottleScope,
  id: string,
): Promise<void> {
  recordAttempt(scope, id);
  if (!hasServiceRoleEnv()) return;
  try {
    const supabase = createServiceRoleClient();
    await supabase.rpc("record_rate_limit_attempt", {
      p_bucket_key: key(scope, id),
      p_window_seconds: WINDOW_SECONDS,
    });
  } catch {
    // Fallback already recorded in process-local map.
  }
}

export async function clearAttemptsShared(
  scope: ThrottleScope,
  id: string,
): Promise<void> {
  clearAttempts(scope, id);
  if (!hasServiceRoleEnv()) return;
  try {
    const supabase = createServiceRoleClient();
    await supabase.rpc("clear_rate_limit", {
      p_bucket_key: key(scope, id),
    });
  } catch {
    // Process-local map already cleared.
  }
}

/** Everything a driver-auth flow needs; `pin_hash` is server-only. */
export interface DriverAuthRecord {
  id: string;
  business_id: string;
  name: string;
  phone_number: string;
  whatsapp_number: string | null;
  pin_hash: string | null;
  token_version: number;
}

/**
 * Columns safe to expose to authenticated drivers (omits internal_notes and
 * idempotency_key).
 */
export const DRIVER_ORDER_COLUMNS =
  "id, order_number, created_at, updated_at, status, customer_name, customer_phone, pickup_address, pickup_lat, pickup_lng, pickup_contact_name, pickup_contact_phone, dropoff_address, dropoff_lat, dropoff_lng, dropoff_contact_name, dropoff_contact_phone, items, pickup_time_window_start, pickup_time_window_end, dropoff_time_window_start, dropoff_time_window_end, special_instructions, assigned_driver_id, business_id, customer_id, payment_method, payment_status, delivery_fee, total_amount, escalation_reason, dropoff_place_id, dropoff_source, dropoff_precision, pickup_place_id, pickup_source, pickup_precision";

/**
 * Find a non-disabled driver by either of their numbers in one query.
 * Off-duty drivers (`is_active = false`) can still log in and reset their PIN;
 * admin-disabled drivers (`is_disabled = true`) are blocked.
 */
export async function findActiveDriverByPhone(
  phone: string,
): Promise<DriverAuthRecord | null> {
  const supabase = createServiceRoleClient();
  const candidates = [normalizePhone(phone), phone.trim()]
    .filter((p, i, a): p is string => Boolean(p) && a.indexOf(p) === i)
    .map((p) => p.replace(/["\\\r\n]/g, ""))
    .filter((p) => p.length > 0);

  if (candidates.length === 0) return null;

  const orFilter = candidates
    .flatMap((value) => [
      `phone_number.eq."${value}"`,
      `whatsapp_number.eq."${value}"`,
    ])
    .join(",");

  const { data } = await supabase
    .from("drivers")
    .select(
      "id, business_id, name, phone_number, whatsapp_number, pin_hash, token_version",
    )
    .eq("is_disabled", false)
    .or(orFilter)
    .limit(1)
    .maybeSingle();

  return data ?? null;
}

export interface AuthenticatedDriver {
  driverId: string;
  businessId: string;
  name: string;
  isActive: boolean;
  tokenVersion: number;
}

/**
 * Authenticate a driver API request by verifying both the signed JWT and the
 * driver's live database state (`is_disabled === false` and `token_version`).
 */
export async function verifyActiveDriverRequest(
  request: NextRequest,
): Promise<AuthenticatedDriver | null> {
  const token = await verifyDriverToken(request.headers.get("Authorization"));
  if (!token) return null;

  const supabase = createServiceRoleClient();
  const { data: driver, error } = await supabase
    .from("drivers")
    .select("id, business_id, name, is_active, is_disabled, token_version")
    .eq("id", token.driverId)
    .maybeSingle();

  if (error || !driver || driver.is_disabled) {
    return null;
  }

  const dbTokenVersion = driver.token_version ?? 1;
  const claimTokenVersion = token.tokenVersion ?? 1;
  if (claimTokenVersion !== dbTokenVersion) {
    return null;
  }

  return {
    driverId: driver.id,
    businessId: driver.business_id,
    name: driver.name,
    isActive: driver.is_active,
    tokenVersion: dbTokenVersion,
  };
}

/** A PIN is exactly four digits — same rule the create-driver form enforces. */
export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}
