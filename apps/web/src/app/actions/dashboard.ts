"use server";

import { createClient } from "@repo/shared/supabase/server";

/**
 * Fetch the business the route names. Scoped by organization as well as id so
 * a guessed business id from another tenant resolves to nothing (RLS is the
 * real gate; this keeps the query honest about what it is asking for).
 */
export async function getBusiness(orgId: string, businessId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", businessId)
    .eq("organization_id", orgId)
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
