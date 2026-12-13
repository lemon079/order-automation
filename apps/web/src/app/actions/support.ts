"use server";

import { requireBusinessAccess } from "@/lib/auth/org-access";

export interface SupportRequest {
  id: string;
  business_id: string;
  /** WhatsApp number the conversation came from. */
  customer_phone: string | null;
  /** Number the customer asked to be called back on — what support should ring. */
  callback_phone: string | null;
  customer_name: string | null;
  reason: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

/**
 * List the escalations the ordering agent raised for a business.
 */
export async function getSupportRequests(
  orgId: string,
  businessId: string,
): Promise<SupportRequest[]> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return [];

  const { data, error } = await access.supabase
    .from("support_requests")
    .select("*")
    .eq("business_id", access.businessId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching support requests:", error.message);
    return [];
  }

  return (data as SupportRequest[]) || [];
}

/**
 * Mark an escalation resolved. Membership and business ownership are verified
 * server-side, and affected rows are checked.
 */
export async function resolveSupportRequest(
  orgId: string,
  businessId: string,
  requestId: string,
): Promise<{ ok: boolean; message?: string }> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) {
    if (access.reason === "unauthenticated") {
      return { ok: false, message: "Unauthorized" };
    }
    if (access.reason === "business_not_found") {
      return { ok: false, message: "Business not found" };
    }
    return { ok: false, message: "Forbidden" };
  }

  const { data: updated, error } = await access.supabase
    .from("support_requests")
    .update({ status: "resolved", resolved_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("business_id", access.businessId)
    .select("id");

  if (error) {
    return { ok: false, message: "Failed to resolve the support request." };
  }

  if (!updated || updated.length === 0) {
    return { ok: false, message: "Support request not found." };
  }

  return { ok: true };
}

/**
 * How many escalations are still waiting. Drives the sidebar ping.
 */
export async function getOpenSupportCount(
  orgId: string,
  businessId: string,
): Promise<number> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return 0;

  const { count, error } = await access.supabase
    .from("support_requests")
    .select("id", { count: "exact", head: true })
    .eq("business_id", access.businessId)
    .eq("status", "open");

  if (error) {
    console.error("[getOpenSupportCount]", error.message);
    return 0;
  }
  return count ?? 0;
}
