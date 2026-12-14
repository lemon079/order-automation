"use server";

import {
  createClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { ROUTES } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { checkPhoneVerification, isValidOtpCode } from "@/lib/twilio-verify";
import {
  isThrottledShared,
  recordAttemptShared,
  clearAttemptsShared,
} from "@/lib/auth/driver-auth";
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
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];

  const { data, error } = await supabase
    .from("organization_members")
    .select(`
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
    `)
    .eq("user_id", user.id);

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

  const trimmedName = typeof name === "string" ? name.trim() : "";
  if (!trimmedName || trimmedName.length > 120) {
    return {
      status: 400,
      data: null,
      message: "Please enter a valid business name.",
    };
  }

  let normalizedPhone: string | undefined;
  const hasPhone = Boolean(phone && phone.trim());
  if (hasPhone) {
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
    if (!isValidOtpCode(verificationCode)) {
      return {
        status: 400,
        data: null,
        message: "Verification code must be 6 digits.",
      };
    }
    normalizedPhone = e164;
  }

  const supabase = createServiceRoleClient();

  // Check duplicate org name BEFORE consuming the single-use Twilio Verify OTP.
  const { data: existingOrgs } = await supabase
    .from("organization_members")
    .select("organizations!inner(name)")
    .eq("user_id", user.id);

  const alreadyExists = existingOrgs?.some(
    (m: { organizations: { name: string } | null | { name: string }[] }) => {
      const orgName = Array.isArray(m.organizations) ? m.organizations[0]?.name : m.organizations?.name;
      return orgName?.trim().toLowerCase() === trimmedName.toLowerCase();
    }
  );

  if (alreadyExists) {
    return {
      status: 400,
      data: null,
      message: "You already have a business with that name.",
    };
  }

  let phoneVerified = false;
  if (normalizedPhone && verificationCode) {
    const userKey = `user:${user.id}`;
    if (
      (await isThrottledShared("otp-check", userKey)) ||
      (await isThrottledShared("otp-check", normalizedPhone))
    ) {
      return {
        status: 429,
        data: null,
        message: "Too many verification attempts. Please wait a few minutes and try again.",
      };
    }

    phoneVerified = await checkPhoneVerification(normalizedPhone, verificationCode);
    if (!phoneVerified) {
      await Promise.all([
        recordAttemptShared("otp-check", userKey),
        recordAttemptShared("otp-check", normalizedPhone),
      ]);
      return {
        status: 400,
        data: null,
        message: "That verification code is incorrect or has expired. Please try again.",
      };
    }

    await Promise.all([
      clearAttemptsShared("otp-check", userKey),
      clearAttemptsShared("otp-check", normalizedPhone),
      clearAttemptsShared("otp-send", userKey),
      clearAttemptsShared("otp-send", normalizedPhone),
    ]);
  }

  const rawSlug = trimmedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const baseSlug = rawSlug || `org-${Date.now().toString(36)}`;

  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .insert({ name: trimmedName, slug: baseSlug })
    .select()
    .single();

  let finalOrg = org;

  if (orgError) {
    if (orgError.code === "23505") {
      const uniqueSlug = `${baseSlug}-${Date.now().toString(36)}`;
      const { data: org2, error: org2Error } = await supabase
        .from("organizations")
        .insert({ name: trimmedName, slug: uniqueSlug })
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

  const { error: memberError } = await supabase
    .from("organization_members")
    .insert({ organization_id: finalOrg!.id, user_id: user.id, role: "owner" });

  if (memberError) {
    await supabase.from("organizations").delete().eq("id", finalOrg!.id);
    return {
      status: 500,
      data: null,
      message: friendlyError(memberError.message),
    };
  }

  // Service-role client satisfies the `guard_businesses_protected_columns` trigger
  // when inserting with `phone_verified: true`.
  const { data: businessData, error: businessError } = await supabase.from("businesses").insert({
    organization_id: finalOrg!.id,
    name: trimmedName,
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
      message: friendlyError(businessError?.message ?? "Failed to create business"),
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
