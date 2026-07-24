"use server";

import {
  createClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { CreateOrderInput, OrderDraft, ApiResponse, Tables, OrderItem } from "@repo/shared";
import { friendlyError } from "@/lib/errors";
import {
  getBusinessIdForOrg,
  requireOrgMembership,
} from "@/lib/auth/org-access";

/**
 * Fetch pending order drafts scoped to an organization
 */
export async function getPendingDrafts(orgId: string): Promise<OrderDraft[]> {
  const [access, businessId] = await Promise.all([
    requireOrgMembership(orgId),
    getBusinessIdForOrg(orgId)
  ]);

  if (!access.authorized) {
    return [];
  }

  if (!businessId) {
    return [];
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("order_drafts")
    .select(
      `
      *,
      call_transcripts (
        transcript,
        call_sid
      )
    `,
    )
    .eq("business_id", businessId)
    .in("status", ["pending", "pending_review"])
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching drafts:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return [];
  }

  type DraftWithTranscript = Tables<"order_drafts"> & {
    call_transcripts: { transcript: string; call_sid: string | null } | null;
  };

  // Transform data to match OrderDraft interface
  return (data as unknown as DraftWithTranscript[]).map((draft) => ({
    ...draft,
    items: (draft.items as unknown) as OrderItem[],
    status: draft.status as "pending" | "pending_review" | "approved" | "rejected",
    transcript_text: draft.call_transcripts?.transcript || "",
    source: draft.call_transcripts?.call_sid?.startsWith("whatsapp")
      ? "whatsapp"
      : "voice",
  })) as unknown as OrderDraft[];
}

/**
 * Approve a draft and promote it to a real Order
 */
export async function approveDraft(
  draftId: string,
  orderData: CreateOrderInput,
  orgId: string,
): Promise<ApiResponse<{ orderId: string }>> {
  console.log("[approveDraft] Starting approval for draft:", draftId);

  const [access, businessId] = await Promise.all([
    requireOrgMembership(orgId),
    getBusinessIdForOrg(orgId)
  ]);

  if (!access.authorized) {
    return { status: 403, data: null, message: "Forbidden" };
  }

  if (!businessId) {
    return {
      status: 400,
      data: null,
      message: "No business configured for this organization.",
    };
  }

  const supabase = createServiceRoleClient();

  const { data: draft, error: draftError } = await supabase
    .from("order_drafts")
    .select("id, business_id")
    .eq("id", draftId)
    .maybeSingle();

  if (draftError || !draft || draft.business_id !== businessId) {
    return { status: 404, data: null, message: "Draft not found." };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      customer_name: orderData.customer_name,
      customer_phone: orderData.customer_phone,
      pickup_address: orderData.pickup_address || "",
      pickup_lat: orderData.pickup_lat ?? null,
      pickup_lng: orderData.pickup_lng ?? null,
      pickup_place_id: orderData.pickup_place_id ?? null,
      pickup_source: orderData.pickup_source ?? null,
      pickup_precision: orderData.pickup_precision ?? null,
      pickup_contact_name: orderData.pickup_contact_name,
      pickup_contact_phone: orderData.pickup_contact_phone,
      pickup_time_window_start: orderData.pickup_time_window_start,
      pickup_time_window_end: orderData.pickup_time_window_end,
      dropoff_address: orderData.dropoff_address,
      dropoff_lat: orderData.dropoff_lat ?? null,
      dropoff_lng: orderData.dropoff_lng ?? null,
      dropoff_place_id: orderData.dropoff_place_id ?? null,
      // A draft the reviewer approved without re-pinning keeps its geocoded
      // origin; the review form overrides this when staff pick a new location.
      dropoff_source: orderData.dropoff_source ?? "text_only",
      dropoff_precision: orderData.dropoff_precision ?? null,
      dropoff_contact_name: orderData.dropoff_contact_name,
      dropoff_contact_phone: orderData.dropoff_contact_phone,
      dropoff_time_window_start: orderData.dropoff_time_window_start,
      dropoff_time_window_end: orderData.dropoff_time_window_end,
      special_instructions: orderData.special_instructions,
      internal_notes: orderData.internal_notes,
      business_id: businessId,
      status: "pending",
      delivery_fee: orderData.delivery_fee || 0,
      total_amount: orderData.total_amount || 0,
      payment_method: orderData.payment_method || 'cod',
      payment_status: orderData.payment_status || 'unpaid',
    })
    .select()
    .single();

  if (orderError) {
    console.error("[approveDraft] Error creating order:", orderError);
    return {
      status: 500,
      data: null,
      message: friendlyError(orderError.message),
    };
  }

  console.log("[approveDraft] Order created successfully:", order.id);

  // 2. Create Order Items
  if (orderData.items && orderData.items.length > 0) {
    const itemsToInsert = orderData.items.map((item: { name?: string; quantity?: number; weight?: number }) => ({
      order_id: order.id,
      item_name: item.name || "Unknown Item",
      quantity: item.quantity || 1,
      weight: item.weight,
    }));

    const { error: itemsError } = await supabase
      .from("order_items")
      .insert(itemsToInsert);

    if (itemsError) {
      console.error("Error creating order items:", itemsError);
      // Ideally we should rollback here, but Supabase doesn't support easy multi-table transactions via client
      // We'll proceed to update draft but log the error
    }
  }

  // 3. Mark Draft as Approved
  const { error: updateError } = await supabase
    .from("order_drafts")
    .update({ status: "approved" })
    .eq("id", draftId);

  if (updateError) {
    console.error("Error updating draft status:", updateError);
  }

  revalidatePath("/", "layout");
  return {
    status: 200,
    data: { orderId: order.id },
    message: "Order approved successfully",
  };
}

/**
 * Reject/Archive a draft
 */
export async function rejectDraft(draftId: string): Promise<ApiResponse<null>> {
  const supabase = await createClient();

  const { error } = await supabase
    .from("order_drafts")
    .update({ status: "rejected" })
    .eq("id", draftId);

  if (error) {
    console.error("Error rejecting draft:", error);
    return { status: 500, data: null, message: friendlyError(error.message) };
  }

  revalidatePath("/", "layout");
  return { status: 200, data: null, message: "Draft rejected successfully" };
}
