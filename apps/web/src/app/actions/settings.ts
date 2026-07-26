"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";
import { LOGO_BUCKET } from "@/lib/constants";
import { isValidPkMobile, normalizePhone } from "@/lib/phone";
import { checkPhoneVerification } from "@/lib/twilio-verify";

/**
 * Resolve a business the caller is verified to have access to. Settings used to
 * take only an orgId and act on the org's oldest business, which silently
 * edited the wrong tenant once an org had a second business.
 */
async function requireBusiness(orgId: string, businessId: string) {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    throw new Error(
      access.reason === 'unauthenticated' ? 'Unauthorized' : 'Forbidden',
    );
  }

  const { data: business } = await access.supabase
    .from('businesses')
    .select('id')
    .eq('id', businessId)
    .eq('organization_id', orgId)
    .maybeSingle();

  if (!business) {
    throw new Error('Business not found');
  }

  return { supabase: access.supabase, businessId: business.id };
}

export async function getBusinessSettings(orgId: string, businessId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('businesses')
    .select('id, name, jazzcash_number, twilio_number, logo_url, phone, phone_verified, support_phones, support_whatsapp_enabled')
    .eq('id', businessId)
    .eq('organization_id', orgId)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to fetch business settings');
  }

  return data;
}

/**
 * Whether the owner still needs to fill in their business details. True when the
 * business has configured NOTHING beyond onboarding basics — no JazzCash, no
 * support numbers, and no knowledge Q&As. Adding any one of them clears it, so a
 * freshly-onboarded shop gets a gentle nudge toward Settings that self-resolves.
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

  const { count } = await supabase
    .from("business_knowledge")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId);
  const hasKnowledge = (count ?? 0) > 0;

  return { needsSetup: !(hasJazzcash || hasSupport || hasKnowledge) };
}

/**
 * Set the business phone the same way onboarding does: proven by a one-time code
 * (Twilio Verify) before it is written, so the number is never stored unverified.
 *
 * This exists for the case where onboarding was completed WITHOUT a phone — the
 * owner can add it later here. It is deliberately one-way: once a business has a
 * verified phone it cannot be changed (customers/tenants depend on it, and the
 * onboarding OTP already proved ownership). Both paths converge on the same
 * single source of truth, `businesses.phone` + `phone_verified`.
 */
export async function setBusinessPhone(
  orgId: string,
  businessId: string,
  phone: string,
  code: string,
): Promise<{ phone: string }> {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  const { data: current } = await supabase
    .from('businesses')
    .select('phone_verified')
    .eq('id', id)
    .maybeSingle();

  if (current?.phone_verified) {
    throw new Error('Your business phone is already verified and cannot be changed.');
  }

  const e164 = normalizePhone(phone);
  if (!e164) {
    throw new Error('That phone number is not valid. Use a format like +92 300 1234567.');
  }

  const approved = await checkPhoneVerification(e164, code);
  if (!approved) {
    throw new Error('That verification code is incorrect or has expired.');
  }

  const { error } = await supabase
    .from('businesses')
    .update({ phone: e164, phone_verified: true })
    .eq('id', id)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error('Failed to save the business phone.');
  }

  return { phone: e164 };
}

/**
 * The JazzCash number is served to customers by the driver app, so letting a
 * caller name the target business would allow retargeting another tenant's
 * payment details. Membership in the owning org is re-verified server-side.
 */
export async function updateBusinessSettings(
  orgId: string,
  businessId: string,
  jazzcashNumber: string,
  supportPhones: string[] = [],
  supportWhatsappEnabled: boolean = false,
) {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  // JazzCash accounts are Pakistani mobile numbers; store one canonical E.164
  // form so the driver app always shows the same digits. Empty clears it.
  const jazzTrimmed = jazzcashNumber.trim();
  if (jazzTrimmed && !isValidPkMobile(jazzTrimmed)) {
    throw new Error('That JazzCash number is not a valid Pakistani mobile number.');
  }

  // At least one support number is REQUIRED: it is the only escape hatch the
  // ordering agent has when a customer is stuck, and `support_whatsapp_enabled`
  // is meaningless without one. Enforced here as well as in the form so the
  // requirement cannot be skipped by calling the action directly. Drop blank
  // rows the form leaves behind, canonicalize to E.164, cap at 2.
  const normalizedSupport = supportPhones
    .filter((p) => p && p.trim())
    .map((p) => {
      const e164 = normalizePhone(p);
      if (!e164) {
        throw new Error('One of the support numbers is not a valid phone number. Use a format like +92 300 1234567.');
      }
      return e164;
    });
  if (normalizedSupport.length === 0) {
    throw new Error('At least one support number is required so customers can reach a human.');
  }
  if (normalizedSupport.length > 2) {
    throw new Error('You can add at most 2 support numbers.');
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
    .from('businesses')
    .update(updates)
    .eq('id', id)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error('Failed to update business settings');
  }
}

/**
 * Record the logo that the browser has just uploaded to
 * `business-logos/<businessId>/logo.webp`.
 *
 * The URL is derived here rather than accepted from the client — the caller
 * only names a business it is verified to belong to, so it cannot point the
 * column at an arbitrary host. The object is overwritten in place, so the URL
 * never changes; a `?v=` stamp is appended to defeat the CDN and browser cache
 * that would otherwise keep serving the previous logo.
 */
export async function updateBusinessLogo(orgId: string, businessId: string) {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  const { data } = supabase.storage
    .from(LOGO_BUCKET)
    .getPublicUrl(`${id}/logo.webp`);

  const logoUrl = `${data.publicUrl}?v=${Date.now()}`;

  const { error } = await supabase
    .from('businesses')
    .update({ logo_url: logoUrl })
    .eq('id', id)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error('Failed to save the logo');
  }

  return logoUrl;
}

export async function removeBusinessLogo(orgId: string, businessId: string) {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  await supabase.storage.from(LOGO_BUCKET).remove([`${id}/logo.webp`]);

  const { error } = await supabase
    .from('businesses')
    .update({ logo_url: null })
    .eq('id', id)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error('Failed to remove the logo');
  }
}
