import { createClient as createServerClient } from "@repo/shared/supabase/server";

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
    role: membership.role as "owner" | "admin" | "member",
    supabase,
  };
}

export async function getBusinessIdForOrg(orgId: string) {
  const supabase = await createServerClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("id")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return business?.id ?? null;
}
