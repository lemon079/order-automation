"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";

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
 * List the escalations the ordering agent raised for a business. Reads through
 * the RLS user-session client so a caller only ever sees rows for orgs they
 * belong to; the explicit business_id filter narrows that to the one business.
 */
export async function getSupportRequests(
  orgId: string,
  businessId: string,
): Promise<SupportRequest[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("support_requests")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching support requests:", error.message);
    return [];
  }

  return (data as SupportRequest[]) || [];
}

/**
 * Mark an escalation resolved. Membership in the owning org is re-verified here
 * (mirroring settings.ts requireBusiness) so a caller cannot resolve another
 * tenant's requests, and the update is scoped to both the request id and the
 * business it belongs to.
 */
export async function resolveSupportRequest(
  orgId: string,
  businessId: string,
  requestId: string,
): Promise<{ ok: boolean; message?: string }> {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    return {
      ok: false,
      message: access.reason === "unauthenticated" ? "Unauthorized" : "Forbidden",
    };
  }

  const { data: business } = await access.supabase
    .from("businesses")
    .select("id")
    .eq("id", businessId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!business) {
    return { ok: false, message: "Business not found" };
  }

  const { error } = await access.supabase
    .from("support_requests")
    .update({ status: "resolved", resolved_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("business_id", businessId);

  if (error) {
    return { ok: false, message: "Failed to resolve the support request." };
  }

  return { ok: true };
}

/**
 * How many escalations are still waiting. Drives the sidebar ping, so it is a
 * HEAD count rather than a full fetch — the badge only needs the number.
 * Returns 0 rather than throwing: a failed count must never break the sidebar.
 */
export async function getOpenSupportCount(
  orgId: string,
  businessId: string,
): Promise<number> {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) return 0;

  const supabase = await createClient();
  const { count, error } = await supabase
    .from("support_requests")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("status", "open");

  if (error) {
    console.error("[getOpenSupportCount]", error.message);
    return 0;
  }
  return count ?? 0;
}
