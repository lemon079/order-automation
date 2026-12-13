"use server";

import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { ROUTES } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import {
  getBusinessIdForOrg,
  requireBusinessAccess,
  requireOrgMembership,
} from "@/lib/auth/org-access";
import { normalizePhone } from "@/lib/phone";

export interface Driver {
  id: string;
  business_id: string;
  name: string;
  phone_number: string;
  whatsapp_number: string;
  /** bcrypt hash — server-only. Never selected into admin/client responses. */
  pin_hash?: string;
  is_active: boolean;
  active_order_count: number;
  created_at: string;
}

export type BulkDriverInput =
  | { name: string; phone: string; pin: string }
  | { name: string; phone_number: string; pin: string };

const MAX_BULK_DRIVERS = 50;

const driverInputSchema = z.object({
  name: z.string().trim().min(1, "Driver name is required").max(120, "Driver name is too long"),
  phone: z.string().trim().min(1, "Phone number is required"),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

async function authorizeDriverScope(orgId: string, businessId?: string) {
  if (businessId) {
    const access = await requireBusinessAccess(orgId, businessId);
    if (!access.authorized) {
      if (access.reason === "unauthenticated") {
        return { ok: false as const, status: 401, message: "Unauthorized" };
      }
      if (access.reason === "business_not_found") {
        return { ok: false as const, status: 404, message: "Business not found" };
      }
      return { ok: false as const, status: 403, message: "Forbidden" };
    }
    return { ok: true as const, supabase: access.supabase, businessId: access.businessId };
  }

  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    return access.reason === "unauthenticated"
      ? { ok: false as const, status: 401, message: "Unauthorized" }
      : { ok: false as const, status: 403, message: "Forbidden" };
  }

  const resolvedBusinessId = await getBusinessIdForOrg(orgId, access.supabase);
  if (!resolvedBusinessId) {
    return { ok: false as const, status: 404, message: "Business not found" };
  }

  return { ok: true as const, supabase: access.supabase, businessId: resolvedBusinessId };
}

export async function getDriversForOrg(
  orgId: string,
  businessId?: string,
): Promise<Driver[]> {
  const scope = await authorizeDriverScope(orgId, businessId);
  if (!scope.ok) return [];

  const { data: drivers, error } = await scope.supabase
    .from("drivers")
    .select(
      "id, business_id, name, phone_number, whatsapp_number, is_active, active_order_count, created_at",
    )
    .eq("business_id", scope.businessId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching drivers:", error.message);
    return [];
  }

  return (drivers as Driver[]) || [];
}

export async function createDriverAction(
  orgId: string,
  nameOrData:
    | string
    | { name: string; phone_number?: string; phone?: string; pin: string },
  phoneOrBusinessId?: string,
  pinArg?: string,
  businessIdArg?: string,
) {
  const rawName = typeof nameOrData === "string" ? nameOrData : nameOrData.name;
  const rawPhone =
    typeof nameOrData === "string"
      ? (phoneOrBusinessId ?? "")
      : (nameOrData.phone_number ?? nameOrData.phone ?? "");
  const rawPin = typeof nameOrData === "string" ? (pinArg ?? "") : nameOrData.pin;
  const resolvedBusinessId =
    typeof nameOrData === "string" ? businessIdArg : phoneOrBusinessId;

  const scope = await authorizeDriverScope(orgId, resolvedBusinessId);
  if (!scope.ok) {
    return { status: scope.status, message: scope.message };
  }

  const parsed = driverInputSchema.safeParse({
    name: rawName,
    phone: rawPhone,
    pin: rawPin,
  });
  if (!parsed.success) {
    return {
      status: 400,
      message: parsed.error.issues[0]?.message ?? "Invalid driver details.",
    };
  }

  const normalizedPhone = normalizePhone(parsed.data.phone);
  if (!normalizedPhone) {
    return { status: 400, message: "That driver phone number doesn't look right." };
  }

  const supabase = createServiceRoleClient();

  const { data: existing } = await supabase
    .from("drivers")
    .select("id")
    .eq("business_id", scope.businessId)
    .eq("phone_number", normalizedPhone)
    .maybeSingle();

  if (existing) {
    return { status: 400, message: "Driver with this phone number already exists." };
  }

  let pinHash: string;
  try {
    pinHash = await bcrypt.hash(parsed.data.pin, 10);
  } catch (err: unknown) {
    console.error("Error hashing PIN:", err);
    return { status: 500, message: "Failed to create the driver. Please try again." };
  }

  const { error } = await supabase.from("drivers").insert({
    business_id: scope.businessId,
    name: parsed.data.name,
    phone_number: normalizedPhone,
    whatsapp_number: normalizedPhone,
    pin_hash: pinHash,
    is_active: true,
    active_order_count: 0,
  });

  if (error) {
    return { status: 500, message: friendlyError(error.message) };
  }

  revalidatePath(ROUTES.drivers(orgId, scope.businessId));
  return { status: 200, message: "Driver added successfully" };
}

export async function createDriversBulkAction(
  orgId: string,
  driversList: BulkDriverInput[],
  businessId?: string,
) {
  if (driversList.length === 0) return { status: 200, message: "No drivers to create" };
  if (driversList.length > MAX_BULK_DRIVERS) {
    return {
      status: 400,
      message: `You can add at most ${MAX_BULK_DRIVERS} drivers at once.`,
    };
  }

  const scope = await authorizeDriverScope(orgId, businessId);
  if (!scope.ok) {
    return { status: scope.status, message: scope.message };
  }

  const validated: { name: string; phone: string; pin: string }[] = [];
  const seenPhones = new Set<string>();

  for (const item of driversList) {
    const rawPhone = "phone_number" in item ? item.phone_number : item.phone;
    const parsed = driverInputSchema.safeParse({
      name: item.name,
      phone: rawPhone,
      pin: item.pin,
    });
    if (!parsed.success) {
      return {
        status: 400,
        message: parsed.error.issues[0]?.message ?? "Invalid driver details.",
      };
    }

    const normalizedPhone = normalizePhone(parsed.data.phone);
    if (!normalizedPhone) {
      return {
        status: 400,
        message: `"${parsed.data.name || parsed.data.phone}" has an invalid phone number.`,
      };
    }

    if (seenPhones.has(normalizedPhone)) {
      return {
        status: 400,
        message: `Duplicate phone number in list: ${normalizedPhone}.`,
      };
    }
    seenPhones.add(normalizedPhone);
    validated.push({
      name: parsed.data.name,
      phone: normalizedPhone,
      pin: parsed.data.pin,
    });
  }

  const supabase = createServiceRoleClient();

  const { data: existingDrivers } = await supabase
    .from("drivers")
    .select("phone_number")
    .eq("business_id", scope.businessId)
    .in("phone_number", Array.from(seenPhones));

  if (existingDrivers && existingDrivers.length > 0) {
    return {
      status: 400,
      message: `Driver with phone number ${existingDrivers[0].phone_number} already exists.`,
    };
  }

  let rows;
  try {
    rows = await Promise.all(
      validated.map(async (d) => ({
        business_id: scope.businessId,
        name: d.name,
        phone_number: d.phone,
        whatsapp_number: d.phone,
        pin_hash: await bcrypt.hash(d.pin, 10),
        is_active: true,
        active_order_count: 0,
      })),
    );
  } catch (err: unknown) {
    console.error("Error preparing driver rows:", err);
    return { status: 500, message: "Failed to prepare the drivers. Please try again." };
  }

  const { error } = await supabase.from("drivers").insert(rows);

  if (error) {
    return { status: 500, message: friendlyError(error.message) };
  }

  revalidatePath(ROUTES.drivers(orgId, scope.businessId));
  return { status: 200, message: "Drivers added successfully" };
}

export async function deleteDriverAction(
  orgId: string,
  driverId: string,
  businessId?: string,
) {
  const scope = await authorizeDriverScope(orgId, businessId);
  if (!scope.ok) {
    return { status: scope.status, message: scope.message };
  }

  const supabase = createServiceRoleClient();

  const { data: deleted, error } = await supabase
    .from("drivers")
    .delete()
    .eq("id", driverId)
    .eq("business_id", scope.businessId)
    .select("id");

  if (error) {
    return { status: 500, message: friendlyError(error.message) };
  }
  if (!deleted || deleted.length === 0) {
    return { status: 404, message: "Driver not found" };
  }

  revalidatePath(ROUTES.drivers(orgId, scope.businessId));
  return { status: 200, message: "Driver deleted successfully" };
}
