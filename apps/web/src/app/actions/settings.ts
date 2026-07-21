"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";
import { LOGO_BUCKET } from "@/lib/constants";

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
    .select('id, name, jazzcash_number, twilio_number, logo_url')
    .eq('id', businessId)
    .eq('organization_id', orgId)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to fetch business settings');
  }

  return data;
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
  whatsappNumber?: string,
) {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  const updates: { jazzcash_number: string | null; twilio_number?: string } = {
    jazzcash_number: jazzcashNumber.trim() || null,
  };

  // The inbound webhook matches Twilio's `To` against this column, so store it
  // in Twilio's own format ("whatsapp:+14155238886"). twilio_number is NOT NULL
  // and UNIQUE, so an empty value is left untouched rather than nulled.
  if (whatsappNumber !== undefined) {
    const trimmed = whatsappNumber.trim();
    if (trimmed) {
      updates.twilio_number = trimmed.toLowerCase().startsWith('whatsapp:')
        ? trimmed
        : `whatsapp:${trimmed}`;
    }
  }

  const { error } = await supabase
    .from('businesses')
    .update(updates)
    .eq('id', id)
    .eq('organization_id', orgId);

  if (error) {
    // Most likely the UNIQUE constraint on twilio_number.
    if (error.code === '23505') {
      throw new Error('That WhatsApp number is already connected to another business.');
    }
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
