"use server";

import {
  createClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { ROUTES } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  created_at: string;
}

export interface OrganizationMember {
  organization_id: string;
  role: "owner" | "admin" | "member";
  organizations: Organization;
}

export async function getUserOrganizations(): Promise<OrganizationMember[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.from("organization_members").select(`
      organization_id,
      role,
      organizations (
        id,
        name,
        slug,
        logo_url,
        created_at
      )
    `);

  if (error) {
    console.error("Error fetching organizations:", error.message);
    return [];
  }

  return (data as unknown as OrganizationMember[]) ?? [];
}

export async function createOrganization(
  name: string,
): Promise<{ success: boolean; orgId?: string; error?: string }> {
  // Verify the caller is authenticated using the cookie-based client
  const authClient = await createClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "You must be signed in to create an organization.",
    };
  }

  // Use the service-role client for the actual DB writes so RLS doesn't
  // block the INSERT on `organizations` before the membership row exists.
  const supabase = createServiceRoleClient();

  // Check if the user already has an organization with this name
  const { data: existingOrgs } = await supabase
    .from("organization_members")
    .select("organizations!inner(name)")
    .eq("user_id", user.id);

  const alreadyExists = existingOrgs?.some(
    (m: any) => m.organizations?.name?.toLowerCase() === name.toLowerCase(),
  );

  if (alreadyExists) {
    return {
      success: false,
      error: "You already have an organization with that name.",
    };
  }

  // Build a URL-safe slug from the org name
  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  // Insert the organization
  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .insert({ name, slug: baseSlug })
    .select()
    .single();

  let finalOrg = org;

  if (orgError) {
    if (orgError.code === "23505") {
      // Slug collision — append a short unique suffix
      const uniqueSlug = `${baseSlug}-${Date.now().toString(36)}`;
      const { data: org2, error: org2Error } = await supabase
        .from("organizations")
        .insert({ name, slug: uniqueSlug })
        .select()
        .single();

      if (org2Error) {
        return { success: false, error: friendlyError(org2Error.message) };
      }
      finalOrg = org2;
    } else {
      return { success: false, error: friendlyError(orgError.message) };
    }
  }

  // Insert the creator as owner
  const { error: memberError } = await supabase
    .from("organization_members")
    .insert({ organization_id: finalOrg!.id, user_id: user.id, role: "owner" });

  if (memberError) {
    // Roll back the org if membership insert fails
    await supabase.from("organizations").delete().eq("id", finalOrg!.id);
    return { success: false, error: friendlyError(memberError.message) };
  }

  revalidatePath(ROUTES.dashboard);
  return { success: true, orgId: finalOrg!.id };
}
