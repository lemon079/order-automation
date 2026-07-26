import { NextRequest, NextResponse } from "next/server";
import type { Database } from "@repo/shared";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { canTransitionTo, type OrderStatus } from "@repo/shared";
import { verifyDriverToken } from "@/lib/auth/driver-jwt";
import { sendOrderStatusWhatsAppNotification } from "@/lib/notifications/whatsapp-order-status";

/**
 * What a driver's "report a problem" reason means for the order.
 *
 * The reason says WHERE the problem is. A driver-side problem (bike broke,
 * shift over) is solved by another driver, so the order goes back to `pending`
 * and re-enters the offer cascade. An order-side problem is NOT: re-offering a
 * wrong address just sends the next driver to the same wrong place, and an
 * unreachable customer is unreachable for everyone too. Those park on
 * `needs_attention` with the cause recorded, for a human to sort out.
 */
const REPORT_REASONS = {
  driver_unavailable: {
    label: "Cannot deliver today",
    redispatch: true,
    escalation: null,
    support: false,
  },
  wrong_address: {
    label: "Wrong address",
    redispatch: false,
    escalation: "wrong_address",
    support: true,
  },
  customer_unreachable: {
    label: "Customer unreachable",
    redispatch: false,
    escalation: "customer_unreachable",
    support: true,
  },
  customer_refused: {
    label: "Customer refused",
    redispatch: false,
    escalation: "customer_refused",
    // The customer does not want it; the owner decides whether to cancel
    // (which restores stock). Nobody needs chasing.
    support: false,
  },
} as const;

type ReportReasonCode = keyof typeof REPORT_REASONS;

/** Older driver builds sent only the button label. */
const LEGACY_REASON_LABELS: Record<string, ReportReasonCode> = {
  "cannot deliver today": "driver_unavailable",
  "wrong address": "wrong_address",
  "customer unreachable": "customer_unreachable",
  "customer refused": "customer_refused",
};

function resolveReasonCode(code: unknown, freeText: string): ReportReasonCode | null {
  if (typeof code === "string" && code in REPORT_REASONS) return code as ReportReasonCode;
  const head = freeText.split("—")[0].trim().toLowerCase();
  return LEGACY_REASON_LABELS[head] ?? null;
}

// GET /api/driver/orders/[id] - Get details for an assigned order
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authHeader = request.headers.get("Authorization");
    const driver = await verifyDriverToken(authHeader);

    if (!driver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();

    // Query order with embedded business JazzCash number in a single database roundtrip
    const { data: rawOrder, error } = await supabase
      .from("orders")
      .select("*, businesses(jazzcash_number)")
      .eq("id", id)
      .eq("assigned_driver_id", driver.driverId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return NextResponse.json({ error: "Order not found or not assigned to you" }, { status: 404 });
      }

      console.error("[Driver Order Details API] Database error:", error);
      return NextResponse.json(
        { error: "Failed to fetch order details" },
        { status: 500 },
      );
    }

    const { businesses, ...order } = rawOrder;
    const jazzcash_number = (businesses as { jazzcash_number?: string | null } | null)?.jazzcash_number ?? null;

    return NextResponse.json({ ...order, jazzcash_number });
  } catch (error) {
    console.error("[Driver Order Details API] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// PATCH /api/driver/orders/[id] - Update order status (in_transit or delivered)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const authHeader = request.headers.get("Authorization");
    const driverToken = await verifyDriverToken(authHeader);

    if (!driverToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { status, action, reason, reason_code, payment_collected } = body;

    const isReport = action === "report_problem";
    const isOfferResponse = action === "accept" || action === "decline";

    if (!isReport && !isOfferResponse && (!status || !["in_transit", "delivered"].includes(status))) {
      return NextResponse.json(
        { error: "Invalid status or action. Status must be 'in_transit' or 'delivered', or action must be 'accept', 'decline', or 'report_problem'" },
        { status: 400 },
      );
    }

    const supabase = createServiceRoleClient();

    // Handle pre-acceptance offer responses (accept / decline)
    if (isOfferResponse) {
      const { data: offer, error: offerError } = await supabase
        .from("order_offers")
        .select("id, expires_at")
        .eq("order_id", id)
        .eq("driver_id", driverToken.driverId)
        .is("responded_at", null)
        .maybeSingle();

      if (offerError || !offer) {
        return NextResponse.json(
          { error: "No open offer found for this order" },
          { status: 404 },
        );
      }

      const responseType = action === "accept" ? "accepted" : "declined";
      const { data: success, error: rpcErr } = await supabase.rpc("resolve_offer", {
        p_offer_id: offer.id,
        p_response: responseType,
      });

      if (rpcErr || !success) {
        return NextResponse.json(
          { error: rpcErr?.message || "Failed to resolve offer or offer already expired" },
          { status: 400 },
        );
      }

      return NextResponse.json({ success: true, action, response: responseType });
    }

    // A driver reporting a failed delivery hands the order back to the
    // business: unassigned and in Pending, with the reason recorded, so it can
    // be reassigned. This is deliberately not a lifecycle transition (going
    // backwards is otherwise forbidden) but an explicit un-assignment.
    if (isReport) {
      const trimmedReason = typeof reason === "string" ? reason.trim() : "";
      if (!trimmedReason) {
        return NextResponse.json({ error: "A reason is required" }, { status: 400 });
      }

      const { data: current, error: loadErr } = await supabase
        .from("orders")
        .select("id, status, internal_notes, order_number, business_id, customer_phone, customer_name")
        .eq("id", id)
        .eq("assigned_driver_id", driverToken.driverId)
        .maybeSingle();

      if (loadErr || !current) {
        return NextResponse.json(
          { error: "Order not found or not assigned to you" },
          { status: 404 },
        );
      }

      if (current.status === "delivered" || current.status === "cancelled") {
        return NextResponse.json(
          { error: `Order #${current.order_number} is already ${current.status}.` },
          { status: 409 },
        );
      }

      // Branch on WHAT went wrong. Only a driver-side problem is fixed by
      // handing the order to a different driver.
      const reasonCode = resolveReasonCode(reason_code, trimmedReason);
      const outcome = reasonCode ? REPORT_REASONS[reasonCode] : REPORT_REASONS.driver_unavailable;

      const stamp = new Date().toISOString();
      const note = `[${stamp}] Delivery problem reported by ${driverToken.name}: ${trimmedReason}`;
      const notes = current.internal_notes ? `${current.internal_notes}\n${note}` : note;

      const { data: updated, error: reportErr } = await supabase
        .from("orders")
        .update({
          status: outcome.redispatch ? "pending" : "needs_attention",
          escalation_reason: outcome.escalation,
          assigned_driver_id: null,
          internal_notes: notes,
        })
        .eq("id", id)
        .eq("assigned_driver_id", driverToken.driverId)
        .select()
        .single();

      if (reportErr) {
        console.error("[Driver Order Update API] Report problem failed:", reportErr);
        return NextResponse.json({ error: "Failed to report the problem" }, { status: 500 });
      }

      // The assignments row is left in place on purpose: it is the audit trail
      // of the attempt that failed.

      if (outcome.redispatch) {
        // Driver-side problem: another driver genuinely solves it.
        const { error: cascadeErr } = await supabase.rpc("offer_next_driver", {
          p_order_id: id,
        });

        if (cascadeErr) {
          console.error(`[Driver Order Update API] Failed to re-offer order ${id} after report_problem:`, cascadeErr);
          // Logged, not fatal: it sits pending and can be assigned by hand.
        }
      }

      // business_id is nullable on orders; without it there is no tenant to file
      // the request against, so skip rather than write an orphan row.
      if (outcome.support && current.business_id) {
        // Someone has to ring the customer to fix the address or reach them.
        // Best-effort: a failure here must not lose the driver's report.
        const { error: supportErr } = await supabase.from("support_requests").insert({
          business_id: current.business_id,
          customer_phone: current.customer_phone,
          callback_phone: current.customer_phone,
          customer_name: current.customer_name,
          reason: `Order #${current.order_number}: ${trimmedReason}`,
          status: "open",
        });
        if (supportErr) {
          console.error(`[Driver Order Update API] Failed to raise support request for ${id}:`, supportErr.message);
        }
      }

      return NextResponse.json(updated);
    }

    // 1. Fetch order to verify assignment
    const { data: order, error: fetchError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", id)
      .eq("assigned_driver_id", driverToken.driverId)
      .single();

    if (fetchError) {
      if (fetchError.code === "PGRST116") {
        return NextResponse.json({ error: "Order not found or not assigned to you" }, { status: 404 });
      }
      console.error("[Driver Order Update API] Fetch error:", fetchError);
      return NextResponse.json({ error: "Failed to fetch order" }, { status: 500 });
    }

    // Short-circuit if order is already in the requested status
    if (order.status === status) {
      return NextResponse.json(order);
    }

    // Enforce the same lifecycle the dashboard uses, so a driver cannot move a
    // cancelled or already-delivered order (e.g. from a stale offline queue
    // draining after the business cancelled it).
    if (!canTransitionTo(order.status as OrderStatus, status as OrderStatus)) {
      return NextResponse.json(
        { error: `Cannot change status from "${order.status}" to "${status}".` },
        { status: 409 },
      );
    }

    // 2. Update order status. On delivery the driver also tells us whether the
    // money actually arrived — they are the only person who knows, and without
    // it payment_status stays 'unpaid' forever and nothing is reconcilable.
    const updates: {
      status: Database["public"]["Enums"]["order_status"];
      payment_status?: Database["public"]["Enums"]["payment_status"];
    } = { status: status as Database["public"]["Enums"]["order_status"] };
    if (status === "delivered" && typeof payment_collected === "boolean") {
      updates.payment_status = payment_collected ? "paid" : "unpaid";
    }

    const { data: updatedOrder, error: updateError } = await supabase
      .from("orders")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (updateError) {
      console.error("[Driver Order Update API] Update error:", updateError);
      return NextResponse.json({ error: "Failed to update order status" }, { status: 500 });
    }

    // 3. Update assignments table audit columns
    const nowISO = new Date().toISOString();
    if (status === "in_transit") {
      const { error: asgError } = await supabase
        .from("assignments")
        .update({ picked_up_at: nowISO })
        .eq("order_id", id)
        .eq("driver_id", driverToken.driverId)
        .is("picked_up_at", null);

      if (asgError) {
        console.error("[Driver Order Update API] Error updating picked_up_at:", asgError);
      }
    } else if (status === "delivered") {
      const { error: asgError } = await supabase
        .from("assignments")
        .update({ delivered_at: nowISO })
        .eq("order_id", id)
        .eq("driver_id", driverToken.driverId)
        .is("delivered_at", null);

      if (asgError) {
        console.error("[Driver Order Update API] Error updating delivered_at:", asgError);
      }
    }

    // 4. Trigger Outbound WhatsApp Notification to Customer for status changes
    if (order.status !== status) {
      await sendOrderStatusWhatsAppNotification({
        orderId: id,
        newStatus: status as OrderStatus,
        previousStatus: order.status as OrderStatus,
        driverName: driverToken.name,
      }).catch((err) => {
        console.error("[Driver Order Update API] Outbound notification error:", err);
      });
    }

    return NextResponse.json(updatedOrder);
  } catch (error) {
    console.error("[Driver Order Update API] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
