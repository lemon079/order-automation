import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient as createServerClient } from "@repo/shared/supabase/server";
import { ORDER_TRANSITIONS, type OrderStatus } from "@repo/shared";
import { sendOrderStatusWhatsAppNotification } from "@/lib/notifications/whatsapp-order-status";

/** Matches the orders_status_check constraint in the DB. */
const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "assigned",
  "picked_up",
  "in_transit",
  "delivered",
  "cancelled",
  "needs_attention",
] as const;

/**
 * Only these fields may be changed through this endpoint. Everything else —
 * business_id, total_amount, order_number, timestamps — is either derived or
 * financially sensitive and must not be client-writable. (The orders RLS
 * UPDATE policy has no WITH CHECK, so business_id could otherwise be rewritten
 * to hand the order to another tenant.)
 */
const patchSchema = z
  .object({
    status: z.enum(ORDER_STATUSES).optional(),
    assigned_driver_id: z.string().uuid().nullable().optional(),
    payment_status: z.enum(["unpaid", "paid"]).optional(),
    payment_method: z.enum(["cod", "jazzcash"]).optional(),
    special_instructions: z.string().max(2000).nullable().optional(),
    internal_notes: z.string().max(2000).nullable().optional(),
    dropoff_contact_name: z.string().max(200).nullable().optional(),
    dropoff_contact_phone: z.string().max(50).nullable().optional(),
  })
  .strict();

/**
 * Loads the order and confirms the caller belongs to the organization that
 * owns it. RLS alone is not relied on here: it has historically been permissive
 * on orders, and this route previously did no scoping at all.
 */
async function loadAuthorizedOrder(orderId: string) {
  const supabase = await createServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  // Relational query joining order -> business -> organization -> members in a
  // single DB roundtrip. Returns 404 if the order doesn't exist OR the caller is
  // not a member of the owning organization.
  //
  // The hop MUST go through `organizations`: businesses and organization_members
  // share no direct foreign key (both reference organizations.id), so embedding
  // organization_members straight under businesses fails with PostgREST PGRST200.
  const { data: rawOrder, error } = await supabase
    .from("orders")
    .select(`
      *,
      businesses!inner (
        organization_id,
        organizations!inner (
          organization_members!inner (
            user_id
          )
        )
      )
    `)
    .eq("id", orderId)
    .eq("businesses.organizations.organization_members.user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Database error:", error);
    return {
      error: NextResponse.json({ error: "Failed to fetch order" }, { status: 500 }),
    };
  }

  if (!rawOrder) {
    // 404 rather than 403 so this cannot be used to probe for order ids.
    return { error: NextResponse.json({ error: "Order not found" }, { status: 404 }) };
  }

  const { businesses, ...order } = rawOrder;

  return { supabase, order, businessId: order.business_id as string };
}

// GET /api/orders/[id] - Get single order
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const result = await loadAuthorizedOrder(id);
    if (result.error) return result.error;

    return NextResponse.json(result.order);
  } catch (error) {
    console.error("Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// PATCH /api/orders/[id] - Update order
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await request.json();

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update", details: parsed.error.issues },
        { status: 400 },
      );
    }

    const updates = parsed.data;
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const result = await loadAuthorizedOrder(id);
    if (result.error) return result.error;
    const { supabase, order, businessId } = result;

    // Enforce the state machine rather than letting any status be written
    // directly (which previously allowed jumping straight to "delivered").
    if (updates.status && updates.status !== order.status) {
      const current = order.status as OrderStatus;
      const allowed = ORDER_TRANSITIONS[current] ?? [];
      if (!allowed.includes(updates.status)) {
        return NextResponse.json(
          {
            error: `Cannot change status from "${current}" to "${updates.status}".`,
            allowed,
          },
          { status: 409 },
        );
      }
    }

    // A driver must belong to the same business as the order.
    if (updates.assigned_driver_id) {
      const { data: driver } = await supabase
        .from("drivers")
        .select("id")
        .eq("id", updates.assigned_driver_id)
        .eq("business_id", businessId)
        .maybeSingle();

      if (!driver) {
        return NextResponse.json(
          { error: "Driver not found for this business" },
          { status: 400 },
        );
      }
    }

    const { data, error } = await supabase
      .from("orders")
      .update(updates)
      .eq("id", id)
      .eq("business_id", businessId)
      .select()
      .single();

    if (error) {
      console.error("Database error:", error);
      return NextResponse.json(
        { error: "Failed to update order" },
        { status: 500 },
      );
    }

    // Log an assignment audit row only when the driver actually changed —
    // this previously inserted a duplicate row on every PATCH that merely
    // echoed back the existing driver.
    if (
      updates.assigned_driver_id &&
      updates.assigned_driver_id !== order.assigned_driver_id
    ) {
      const { error: insertAssignmentError } = await supabase
        .from("assignments")
        .insert({
          order_id: id,
          driver_id: updates.assigned_driver_id,
        });

      if (insertAssignmentError) {
        console.error(
          "[PATCH Order] Error logging assignment audit record:",
          insertAssignmentError,
        );
      }
    }

    // Mark any open order offers as superseded if manually assigned or status changed to assigned
    if (updates.assigned_driver_id || updates.status === "assigned") {
      const { error: offerError } = await supabase
        .from("order_offers")
        .update({ responded_at: new Date().toISOString(), response: "superseded" })
        .eq("order_id", id)
        .is("responded_at", null);

      if (offerError) {
        console.error("[PATCH Order] Error superseding open order_offers:", offerError);
      }
    }

    // Release reserved stock if the order is cancelled.
    if (updates.status === "cancelled" && order.status !== "cancelled") {
      // Rebuild the allocation the reservation produced: put each unit back in
      // the lot it came from. Lines with no recorded batch (non-batch-tracked
      // products, or orders placed before batches existed) restore at product
      // level, which is what restore_stock does when batch_id is null.
      const items = Array.isArray(order.items)
        ? (order.items as {
            product_id?: string;
            quantity?: number;
            batches?: { batch_id: string; quantity: number }[];
          }[])
        : [];
      type RestoreEntry = { product_id?: string; batch_id: string | null; quantity: number };
      const allocation = items.flatMap<RestoreEntry>((i) =>
        i.batches?.length
          ? i.batches.map((b) => ({
              product_id: i.product_id,
              batch_id: b.batch_id,
              quantity: b.quantity,
            }))
          : i.product_id && i.quantity
            ? [{ product_id: i.product_id, batch_id: null, quantity: i.quantity }]
            : [],
      );

      const { error: restoreError } = await supabase.rpc("restore_stock", {
        p_business_id: businessId,
        p_allocation: allocation,
      });
      if (restoreError) {
        console.error("[PATCH Order] Failed to release stock upon cancellation:", restoreError);
        // We log the error but don't fail the request since the status update already succeeded
      }
    }

    if (updates.status && updates.status !== order.status) {
      await sendOrderStatusWhatsAppNotification({
        orderId: id,
        newStatus: updates.status,
        previousStatus: order.status as OrderStatus,
      }).catch((err) => {
        console.error("[PATCH Order] Outbound notification error:", err);
      });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
