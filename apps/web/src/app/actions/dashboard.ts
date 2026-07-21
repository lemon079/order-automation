"use server";

import { createClient } from "@repo/shared/supabase/server";

/**
 * Fetch business data for a given organization ID
 */
export async function getBusinessForOrg(orgId: string) {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Failed to fetch business:", error);
    throw new Error("Failed to fetch business data");
  }

  return data;
}

/**
 * Fetch assignment timeline log for a specific order
 */
export async function getOrderAssignments(orderId: string) {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("assignments")
    .select("*, drivers(name)")
    .eq("order_id", orderId)
    .order("assigned_at", { ascending: true });

  if (error) {
    console.error("Failed to fetch assignments:", error);
    throw new Error("Failed to fetch order assignments");
  }

  return data || [];
}
