"use server";

import { createClient, createServiceRoleClient } from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { friendlyError } from "@/lib/errors";
import { requireOrgMembership } from "@/lib/auth/org-access";
import { normalizePhone } from "@/lib/phone";
import bcrypt from "bcryptjs";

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

export async function getDriversForOrg(orgId: string): Promise<Driver[]> {
    const supabase = await createClient();
    const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

    if (!business) return [];

    const { data: drivers, error } = await supabase
        .from("drivers")
        .select("id, business_id, name, phone_number, whatsapp_number, is_active, active_order_count, created_at")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Error fetching drivers:", error.message);
        return [];
    }

    return (drivers as Driver[]) || [];
}

export async function createDriverAction(
    orgId: string,
    name: string,
    phone: string,
    pin: string
) {
    const authClient = await createClient();

    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business, error: bizError }] = await Promise.all([
        authClient.auth.getUser(),
        authClient.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };

    if (bizError) {
        console.error("Error fetching business:", bizError);
        return { status: 500, message: "Failed to load the business. Please try again." };
    }
    if (!business) return { status: 404, message: "Business not found" };

    // The driver is looked up by this number when they message the WhatsApp bot,
    // so it has to be stored canonically — otherwise "0300…" and "+92300…" read
    // as two different drivers.
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
        return { status: 400, message: "That driver phone number doesn't look right." };
    }

    const supabase = createServiceRoleClient();

    // Check duplicate phone number in this business
    const { data: existing } = await supabase
        .from("drivers")
        .select("id")
        .eq("business_id", business.id)
        .eq("phone_number", normalizedPhone)
        .maybeSingle();

    if (existing) {
        return { status: 400, message: "Driver with this phone number already exists." };
    }

    let pinHash;
    try {
        pinHash = bcrypt.hashSync(pin, 10);
    } catch (err: unknown) {
        console.error("Error hashing PIN:", err);
        return { status: 500, message: "Failed to create the driver. Please try again." };
    }

    const { error } = await supabase
        .from("drivers")
        .insert({
            business_id: business.id,
            name,
            phone_number: normalizedPhone,
            whatsapp_number: normalizedPhone,
            pin_hash: pinHash,
            is_active: true,
            active_order_count: 0
        });

    if (error) {
        return { status: 500, message: friendlyError(error.message) };
    }

    revalidatePath(`/org/${orgId}/drivers`);
    return { status: 200, message: "Driver added successfully" };
}

export async function createDriversBulkAction(
    orgId: string,
    driversList: Array<{ name: string; phone: string; pin: string }>
) {
    if (driversList.length === 0) return { status: 200, message: "No drivers to create" };

    const authClient = await createClient();

    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business, error: bizError }] = await Promise.all([
        authClient.auth.getUser(),
        authClient.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };

    if (bizError) {
        console.error("Error fetching business:", bizError);
        return { status: 500, message: "Failed to load the business. Please try again." };
    }
    if (!business) return { status: 404, message: "Business not found" };

    // Normalize every number up front so a malformed one fails the whole batch
    // loudly rather than silently inserting an unreachable driver.
    const normalized = driversList.map(d => ({ ...d, phone: normalizePhone(d.phone) }));
    const bad = normalized.find(d => !d.phone);
    if (bad) {
        return { status: 400, message: `"${bad.name || bad.phone}" has an invalid phone number.` };
    }

    const supabase = createServiceRoleClient();

    let rows;
    try {
        rows = normalized.map(d => ({
            business_id: business.id,
            name: d.name,
            phone_number: d.phone!,
            whatsapp_number: d.phone!,
            pin_hash: bcrypt.hashSync(d.pin, 10),
            is_active: true,
            active_order_count: 0
        }));
    } catch (err: unknown) {
        console.error("Error preparing driver rows:", err);
        return { status: 500, message: "Failed to prepare the drivers. Please try again." };
    }

    const { error } = await supabase.from("drivers").insert(rows);

    if (error) {
        return { status: 500, message: friendlyError(error.message) };
    }

    revalidatePath(`/org/${orgId}/drivers`);
    return { status: 200, message: "Drivers added successfully" };
}

export async function deleteDriverAction(orgId: string, driverId: string) {
    // The delete runs with the service role (bypasses RLS), so membership and
    // tenant scoping must both be enforced here explicitly.
    const access = await requireOrgMembership(orgId);
    if (!access.authorized) {
        return access.reason === "unauthenticated"
            ? { status: 401, message: "Unauthorized" }
            : { status: 403, message: "Forbidden" };
    }

    const { data: business } = await access.supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

    if (!business) return { status: 404, message: "Business not found" };

    const supabase = createServiceRoleClient();

    const { data: deleted, error } = await supabase
        .from("drivers")
        .delete()
        .eq("id", driverId)
        .eq("business_id", business.id)
        .select("id");

    if (error) {
        return { status: 500, message: friendlyError(error.message) };
    }
    if (!deleted || deleted.length === 0) {
        return { status: 404, message: "Driver not found" };
    }

    revalidatePath(`/org/${orgId}/drivers`);
    return { status: 200, message: "Driver deleted successfully" };
}
