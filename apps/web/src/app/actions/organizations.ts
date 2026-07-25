"use server";

import {
  createClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { ROUTES } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { checkPhoneVerification } from "@/lib/twilio-verify";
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
  businessType?: string,
  verificationCode?: string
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

  // The business phone is proven twice here: it must be well-formed AND the
  // caller must present a one-time code that Twilio Verify still considers valid
  // for that number. The check is done server-side and consumes the single-use
  // code, so a client cannot write a "verified" number it never confirmed. A
  // blank phone is allowed (it can be added + verified later in Settings).
  let normalizedPhone: string | undefined;
  let phoneVerified = false;
  if (phone && phone.trim()) {
    const e164 = normalizePhone(phone);
    if (!e164) {
      return {
        status: 400,
        data: null,
        message: "That phone number doesn't look right. Use a format like +92 300 1234567.",
      };
    }

    if (!verificationCode) {
      return { status: 400, data: null, message: "Phone verification is required." };
    }
    phoneVerified = await checkPhoneVerification(e164, verificationCode);
    if (!phoneVerified) {
      return {
        status: 400,
        data: null,
        message: "That verification code is incorrect or has expired. Please try again.",
      };
    }
    normalizedPhone = e164;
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
    phone: normalizedPhone,
    phone_verified: phoneVerified,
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
