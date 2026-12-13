import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient as createServerClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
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

async function loadAuthorizedOrder(orderId: string) {
  const supabase = await createServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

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
    return { error: NextResponse.json({ error: "Order not found" }, { status: 404 }) };
  }

  const order = Object.fromEntries(
    Object.entries(rawOrder).filter(([k]) => k !== "businesses"),
  ) as Omit<typeof rawOrder, "businesses">;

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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update", details: parsed.error.issues },
        { status: 400 },
      );
    }

    const updates = { ...parsed.data };
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const result = await loadAuthorizedOrder(id);
    if (result.error) return result.error;
    const { supabase, order, businessId } = result;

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

    // Require an assigned driver when transitioning to "assigned".
    if (updates.status === "assigned") {
      const effectiveDriverId =
        updates.assigned_driver_id !== undefined
          ? updates.assigned_driver_id
          : order.assigned_driver_id;
      if (!effectiveDriverId) {
        return NextResponse.json(
          { error: "assigned_driver_id is required when setting status to assigned" },
          { status: 400 },
        );
      }
    }

    // Clear assigned_driver_id when moving an assigned order back to pending.
    if (
      order.status === "assigned" &&
      updates.status === "pending" &&
      updates.assigned_driver_id === undefined
    ) {
      updates.assigned_driver_id = null;
    }

    // A driver must belong to the same business, be active, and not be disabled.
    if (updates.assigned_driver_id) {
      const { data: driver } = await supabase
        .from("drivers")
        .select("id")
        .eq("id", updates.assigned_driver_id)
        .eq("business_id", businessId)
        .eq("is_active", true)
        .eq("is_disabled", false)
        .maybeSingle();

      if (!driver) {
        return NextResponse.json(
          { error: "Active driver not found for this business" },
          { status: 400 },
        );
      }
    }

    // Atomic cancellation + stock restoration via service-role RPC.
    if (updates.status === "cancelled") {
      const admin = createServiceRoleClient();
      const { data: cancelled, error: cancelError } = await admin.rpc(
        "cancel_order_and_restore_stock",
        {
          p_order_id: id,
          p_business_id: businessId,
        },
      );

      if (cancelError) {
        console.error("[PATCH Order] cancel_order_and_restore_stock failed:", cancelError);
        return NextResponse.json(
          { error: "Failed to cancel order" },
          { status: 500 },
        );
      }

      if (!cancelled) {
        return NextResponse.json(
          { error: "Order cannot be cancelled in its current state." },
          { status: 409 },
        );
      }

      const remainingUpdates = { ...updates };
      delete remainingUpdates.status;

      let cancelledOrder: Record<string, unknown> | null = null;
      if (Object.keys(remainingUpdates).length > 0) {
        const { data: updatedAfterCancel } = await supabase
          .from("orders")
          .update(remainingUpdates)
          .eq("id", id)
          .eq("business_id", businessId)
          .select()
          .maybeSingle();
        cancelledOrder = updatedAfterCancel;
      }

      if (!cancelledOrder) {
        const { data: fetched } = await supabase
          .from("orders")
          .select()
          .eq("id", id)
          .eq("business_id", businessId)
          .maybeSingle();
        cancelledOrder = fetched;
      }

      if (order.status !== "cancelled") {
        await sendOrderStatusWhatsAppNotification({
          orderId: id,
          newStatus: "cancelled",
          previousStatus: order.status as OrderStatus,
        }).catch((err) => {
          console.error("[PATCH Order] Outbound notification error:", err);
        });
      }

      return NextResponse.json(cancelledOrder ?? { ...order, status: "cancelled" });
    }

    // Optimistic concurrency guard on current status for non-cancel updates.
    const { data, error } = await supabase
      .from("orders")
      .update(updates)
      .eq("id", id)
      .eq("business_id", businessId)
      .eq("status", order.status)
      .select()
      .maybeSingle();

    if (error) {
      console.error("Database error:", error);
      return NextResponse.json(
        { error: "Failed to update order" },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Order was modified concurrently. Please refresh and try again." },
        { status: 409 },
      );
    }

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
