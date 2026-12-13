import { createClient as createServerClient } from "@repo/shared/supabase/server";

export type OrgRole = "owner" | "admin" | "member";

export async function requireOrgMembership(orgId: string) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { authorized: false as const, reason: "unauthenticated" as const };
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", orgId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return { authorized: false as const, reason: "not_member" as const };
  }

  return {
    authorized: true as const,
    user,
    role: membership.role as OrgRole,
    supabase,
  };
}

export async function requireBusinessAccess(
  orgId: string,
  businessId: string,
  options?: { roles?: OrgRole[] },
) {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    return access;
  }

  if (options?.roles && !options.roles.includes(access.role)) {
    return { authorized: false as const, reason: "insufficient_role" as const };
  }

  const { data: business } = await access.supabase
    .from("businesses")
    .select("id")
    .eq("id", businessId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!business) {
    return { authorized: false as const, reason: "business_not_found" as const };
  }

  return {
    authorized: true as const,
    user: access.user,
    role: access.role,
    supabase: access.supabase,
    businessId: business.id,
  };
}

export async function getBusinessIdForOrg(
  orgId: string,
  existingSupabase?: Awaited<ReturnType<typeof createServerClient>>,
) {
  const supabase = existingSupabase ?? (await createServerClient());
  const { data: business } = await supabase
    .from("businesses")
    .select("id")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return business?.id ?? null;
}
