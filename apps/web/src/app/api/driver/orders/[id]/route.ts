import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { canTransitionTo, type OrderStatus } from "@repo/shared";
import { verifyDriverToken } from "@/lib/auth/driver-jwt";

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

    // Query order and verify it belongs to this driver
    const { data: order, error } = await supabase
      .from("orders")
      .select("*")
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

    // Include the business JazzCash number so the driver can offer online payment
    let jazzcash_number: string | null = null;
    if (order.business_id) {
      const { data: business } = await supabase
        .from("businesses")
        .select("jazzcash_number")
        .eq("id", order.business_id)
        .single();
      jazzcash_number = business?.jazzcash_number ?? null;
    }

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
    const { status, action, reason, payment_collected } = body;

    const isReport = action === "report_problem";

    if (!isReport && (!status || !["in_transit", "delivered"].includes(status))) {
      return NextResponse.json(
        { error: "Invalid status. Must be 'in_transit' or 'delivered'" },
        { status: 400 },
      );
    }

    const supabase = createServiceRoleClient();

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
        .select("id, status, internal_notes, order_number")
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

      const stamp = new Date().toISOString();
      const note = `[${stamp}] Delivery problem reported by ${driverToken.name}: ${trimmedReason}`;
      const notes = current.internal_notes ? `${current.internal_notes}\n${note}` : note;

      const { data: updated, error: reportErr } = await supabase
        .from("orders")
        .update({
          status: "pending",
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
    const updates: { status: string; payment_status?: string } = { status };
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

      // 4. Trigger Outbound WhatsApp Confirmation to Customer
      if (order.business_id) {
        // Fetch business details to get Twilio number
        const { data: business } = await supabase
          .from("businesses")
          .select("name, twilio_number")
          .eq("id", order.business_id)
          .single();

        if (business) {
          const accountSid = process.env.TWILIO_ACCOUNT_SID;
          const authToken = process.env.TWILIO_AUTH_TOKEN;
          const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || business.twilio_number;

          const customerMsg = `🎉 *Your order has been delivered!*

Hi ${order.customer_name || "Customer"}, driver ${driverToken.name} has marked your order #${order.order_number} as delivered. Thank you for ordering! 🌸`;

          if (accountSid && authToken && fromNumber) {
            try {
              const twilioModule = await import("twilio");
              const twilioClient = (twilioModule.default || twilioModule) as (sid: string, token: string) => import('twilio').Twilio;
              const client = twilioClient(accountSid, authToken);
              await client.messages.create({
                body: customerMsg,
                from: fromNumber.startsWith("whatsapp:") ? fromNumber : `whatsapp:${fromNumber}`,
                to: `whatsapp:${order.customer_phone}`,
              });
              console.log(`[Driver Order Update API] Outbound customer notification sent to: ${order.customer_phone}`);
            } catch (err) {
              console.error("[Driver Order Update API] Failed to send outbound customer notification:", err);
            }
          } else {
            console.log(`[Driver Order Update API] (Twilio credentials/number missing) Notification content:`, customerMsg);
          }
        }
      }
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
