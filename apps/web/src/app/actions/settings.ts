"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";

export async function getBusinessSettings(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('businesses')
    .select('id, jazzcash_number')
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
export async function updateBusinessSettings(orgId: string, jazzcashNumber: string) {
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

  const { error } = await supabase
    .from('businesses')
    .update({ jazzcash_number: jazzcashNumber.trim() || null })
    .eq('id', business.id)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error('Failed to update business settings');
  }
}
