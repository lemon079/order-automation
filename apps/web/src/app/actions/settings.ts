"use server";

import { createClient, createServiceRoleClient } from "@repo/shared/supabase/server";
import { requireBusinessAccess } from "@/lib/auth/org-access";
import { LOGO_BUCKET } from "@/lib/constants";
import { isValidPkMobile, normalizePhone } from "@/lib/phone";
import { checkPhoneVerification, isValidOtpCode } from "@/lib/twilio-verify";
import {
  isThrottledShared,
  recordAttemptShared,
  clearAttemptsShared,
} from "@/lib/auth/driver-auth";

async function requireAdminBusiness(orgId: string, businessId: string) {
  const access = await requireBusinessAccess(orgId, businessId, {
    roles: ["owner", "admin"],
  });
  if (!access.authorized) {
    if (access.reason === "unauthenticated") {
      throw new Error("Unauthorized");
    }
    if (access.reason === "business_not_found") {
      throw new Error("Business not found");
    }
    throw new Error("Forbidden");
  }

  return { supabase: access.supabase, businessId: access.businessId, userId: access.user.id };
}

export async function getBusinessSettings(orgId: string, businessId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(
      "id, name, jazzcash_number, twilio_number, logo_url, phone, phone_verified, support_phones, support_whatsapp_enabled",
    )
    .eq("id", businessId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (error) {
    throw new Error("Failed to fetch business settings");
  }

  return data;
}

/**
 * Whether the owner still needs to fill in their business details.
 */
export async function getBusinessSetupStatus(
  orgId: string,
  businessId: string,
): Promise<{ needsSetup: boolean }> {
  const supabase = await createClient();

  const { data: biz } = await supabase
    .from("businesses")
    .select("jazzcash_number, support_phones")
    .eq("id", businessId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!biz) return { needsSetup: false };

  const hasJazzcash = Boolean(biz.jazzcash_number);
  const hasSupport = (biz.support_phones ?? []).length > 0;

  if (hasJazzcash || hasSupport) {
    return { needsSetup: false };
  }

  const { count } = await supabase
    .from("business_knowledge")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId);
  const hasKnowledge = (count ?? 0) > 0;

  return { needsSetup: !hasKnowledge };
}

/**
 * Set the business phone once via Twilio Verify OTP.
 */
export async function setBusinessPhone(
  orgId: string,
  businessId: string,
  phone: string,
  code: string,
): Promise<{ phone: string }> {
  const { supabase, businessId: id, userId } = await requireAdminBusiness(orgId, businessId);

  const { data: current } = await supabase
    .from("businesses")
    .select("phone_verified")
    .eq("id", id)
    .maybeSingle();

  if (current?.phone_verified) {
    throw new Error("Your business phone is already verified and cannot be changed.");
  }

  const e164 = normalizePhone(phone);
  if (!e164) {
    throw new Error("That phone number is not valid. Use a format like +92 300 1234567.");
  }

  if (!isValidOtpCode(code)) {
    throw new Error("Verification code must be 6 digits.");
  }

  const userKey = `user:${userId}`;
  if (
    (await isThrottledShared("otp-check", userKey)) ||
    (await isThrottledShared("otp-check", e164))
  ) {
    throw new Error("Too many verification attempts. Please wait a few minutes and try again.");
  }

  const approved = await checkPhoneVerification(e164, code);
  if (!approved) {
    await Promise.all([
      recordAttemptShared("otp-check", userKey),
      recordAttemptShared("otp-check", e164),
    ]);
    throw new Error("That verification code is incorrect or has expired.");
  }

  await Promise.all([
    clearAttemptsShared("otp-check", userKey),
    clearAttemptsShared("otp-check", e164),
    clearAttemptsShared("otp-send", userKey),
    clearAttemptsShared("otp-send", e164),
  ]);

  // Service-role client satisfies `guard_businesses_protected_columns` trigger;
  // `.eq("phone_verified", false)` prevents concurrent overwrite races.
  const admin = createServiceRoleClient();
  const { data: updated, error } = await admin
    .from("businesses")
    .update({ phone: e164, phone_verified: true })
    .eq("id", id)
    .eq("organization_id", orgId)
    .eq("phone_verified", false)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error("Failed to save the business phone.");
  }

  if (!updated) {
    throw new Error("Your business phone is already verified and cannot be changed.");
  }

  return { phone: e164 };
}

export async function updateBusinessSettings(
  orgId: string,
  businessId: string,
  jazzcashNumber: string,
  supportPhones: string[] = [],
  supportWhatsappEnabled: boolean = false,
) {
  const { supabase, businessId: id } = await requireAdminBusiness(orgId, businessId);

  const jazzTrimmed = jazzcashNumber.trim();
  if (jazzTrimmed && !isValidPkMobile(jazzTrimmed)) {
    throw new Error("That JazzCash number is not a valid Pakistani mobile number.");
  }

  const normalizedSupport = Array.from(
    new Set(
      supportPhones
        .filter((p) => p && p.trim())
        .map((p) => {
          const e164 = normalizePhone(p);
          if (!e164) {
            throw new Error(
              "One of the support numbers is not a valid phone number. Use a format like +92 300 1234567.",
            );
          }
          return e164;
        }),
    ),
  );
  if (normalizedSupport.length === 0) {
    throw new Error("At least one support number is required so customers can reach a human.");
  }
  if (normalizedSupport.length > 2) {
    throw new Error("You can add at most 2 support numbers.");
  }

  const updates: {
    jazzcash_number: string | null;
    support_phones: string[];
    support_whatsapp_enabled: boolean;
  } = {
    jazzcash_number: jazzTrimmed ? normalizePhone(jazzTrimmed) : null,
    support_phones: normalizedSupport,
    support_whatsapp_enabled: supportWhatsappEnabled,
  };

  const { error } = await supabase
    .from("businesses")
    .update(updates)
    .eq("id", id)
    .eq("organization_id", orgId);

  if (error) {
    throw new Error("Failed to update business settings");
  }
}

export async function updateBusinessLogo(orgId: string, businessId: string) {
  const { supabase, businessId: id } = await requireAdminBusiness(orgId, businessId);

  const { data } = supabase.storage
    .from(LOGO_BUCKET)
    .getPublicUrl(`${id}/logo.webp`);

  const logoUrl = `${data.publicUrl}?v=${Date.now()}`;

  const { error } = await supabase
    .from("businesses")
    .update({ logo_url: logoUrl })
    .eq("id", id)
    .eq("organization_id", orgId);

  if (error) {
    throw new Error("Failed to save the logo");
  }

  return logoUrl;
}

export async function removeBusinessLogo(orgId: string, businessId: string) {
  const { supabase, businessId: id } = await requireAdminBusiness(orgId, businessId);

  const { error: storageError } = await supabase.storage
    .from(LOGO_BUCKET)
    .remove([`${id}/logo.webp`]);

  if (storageError) {
    console.error("[removeBusinessLogo] Storage removal failed:", storageError.message);
    throw new Error("Failed to remove the logo");
  }

  const { error } = await supabase
    .from("businesses")
    .update({ logo_url: null })
    .eq("id", id)
    .eq("organization_id", orgId);

  if (error) {
    throw new Error("Failed to remove the logo");
  }
}
