"use server";

import { createClient } from "@repo/shared/supabase/server";

export async function getBusinessSettings(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('businesses')
    .select('id, jazzcash_number')
    .eq('organization_id', orgId)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to fetch business settings');
  }

  return data;
}

export async function updateBusinessSettings(businessId: string, jazzcashNumber: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('businesses')
    .update({ jazzcash_number: jazzcashNumber.trim() || null })
    .eq('id', businessId);

  if (error) {
    throw new Error('Failed to update business settings');
  }
}
