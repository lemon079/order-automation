"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";

export async function getBusinessSettings(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('businesses')
    .select('id, jazzcash_number, twilio_number')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to fetch business settings');
  }

  return data;
}

/**
 * The JazzCash number is served to customers by the driver app, so letting a
 * caller name the target business would allow retargeting another tenant's
 * payment details. The business is resolved server-side from an org the caller
 * is verified to belong to.
 */
export async function updateBusinessSettings(
  orgId: string,
  jazzcashNumber: string,
  whatsappNumber?: string,
) {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    throw new Error(
      access.reason === 'unauthenticated' ? 'Unauthorized' : 'Forbidden',
    );
  }

  const supabase = await createClient();
  const { data: business } = await supabase
    .from('businesses')
    .select('id')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!business) {
    throw new Error('Business not found');
  }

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
    .eq('id', business.id)
    .eq('organization_id', orgId);

  if (error) {
    // Most likely the UNIQUE constraint on twilio_number.
    if (error.code === '23505') {
      throw new Error('That WhatsApp number is already connected to another business.');
    }
    throw new Error('Failed to update business settings');
  }
}
