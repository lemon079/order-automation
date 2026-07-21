"use server";

import {
  createClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { ROUTES } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { ApiResponse } from "@repo/shared";

export interface OrganizationBusiness {
  id: string;
  name: string;
  logo_url: string | null;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  created_at: string;
  businesses?: OrganizationBusiness[] | null;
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
        created_at,
        businesses (
          id,
          name,
          logo_url
        )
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
  phone?: string,
  address?: string,
  businessType?: string
): Promise<ApiResponse<{ orgId: string; businessId: string }>> {
  // Verify the caller is authenticated using the cookie-based client
  const authClient = await createClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();

  if (authError || !user) {
    return {
      status: 401,
      data: null,
      message: "You must be signed in to create a business.",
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
    (m: { organizations: { name: string } | null | { name: string }[] }) => {
      const orgName = Array.isArray(m.organizations) ? m.organizations[0]?.name : m.organizations?.name;
      return orgName?.toLowerCase() === name.toLowerCase();
    }
  );

  if (alreadyExists) {
    return {
      status: 400,
      data: null,
      message: "You already have a business with that name.",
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
        return {
          status: 500,
          data: null,
          message: friendlyError(org2Error.message),
        };
      }
      finalOrg = org2;
    } else {
      return {
        status: 500,
        data: null,
        message: friendlyError(orgError.message),
      };
    }
  }

  // Insert the creator as owner
  const { error: memberError } = await supabase
    .from("organization_members")
    .insert({ organization_id: finalOrg!.id, user_id: user.id, role: "owner" });

  if (memberError) {
    // Roll back the org if membership insert fails
    await supabase.from("organizations").delete().eq("id", finalOrg!.id);
    return {
      status: 500,
      data: null,
      message: friendlyError(memberError.message),
    };
  }

  const { data: businessData, error: businessError } = await supabase.from("businesses").insert({
    organization_id: finalOrg!.id,
    name,
    phone,
    address,
    business_type: businessType || "general",
    twilio_number: `whatsapp:+pending-${finalOrg!.id.replace(/-/g, "").slice(0, 12)}`,
  }).select("id").single();

  if (businessError || !businessData) {
    await supabase
      .from("organization_members")
      .delete()
      .eq("organization_id", finalOrg!.id);
    await supabase.from("organizations").delete().eq("id", finalOrg!.id);
    return {
      status: 500,
      data: null,
      message: friendlyError(businessError.message),
    };
  }

  revalidatePath(ROUTES.dashboard(finalOrg!.id, businessData.id));
  return {
    status: 200,
    data: {
      orgId: finalOrg!.id,
      businessId: businessData.id,
    },
    message: "Organization created successfully",
  };
}
