import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { type OrderStatus } from "@repo/shared";

export interface SendOrderStatusNotificationParams {
  orderId: string;
  newStatus: OrderStatus;
  previousStatus?: OrderStatus;
  driverName?: string;
  driverPhone?: string;
}

/** Ensure an outbound address carries the whatsapp: channel prefix. */
function whatsappAddr(num: string): string {
  const n = (num || "").trim();
  return n.toLowerCase().startsWith("whatsapp:") ? n : `whatsapp:${n}`;
}

export function formatOrderStatusMessage({
  status,
  customerName,
  orderNumber,
  businessName,
  driverName,
  driverPhone,
}: {
  status: OrderStatus;
  customerName?: string | null;
  orderNumber: string | number;
  businessName?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
}): string | null {
  const name = customerName || "Customer";
  const biz = businessName ? ` from ${businessName}` : "";

  switch (status) {
    case "confirmed":
      return `✅ *Order Confirmed!*\n\nHi ${name}, your order #${orderNumber}${biz} has been confirmed.`;
    case "assigned": {
      if (driverName) {
        const phoneStr = driverPhone ? ` (${driverPhone})` : "";
        return `📦 *Order Assigned!*\n\nHi ${name}, ${driverName} will get you your order #${orderNumber}${biz}${phoneStr}.`;
      }
      return `📦 *Order Assigned!*\n\nHi ${name}, a delivery driver will get you your order #${orderNumber}${biz}.`;
    }
    case "picked_up":
    case "in_transit":
      return `🚚 *Order In Transit!*\n\nHi ${name}, your order #${orderNumber}${biz} is now in transit and on its way to you!`;
    case "delivered":
      return `🎉 *Your order has been delivered!*\n\nHi ${name}, your order #${orderNumber}${biz} has been marked as delivered. Thank you for ordering! 🌸`;
    case "cancelled":
      return `❌ *Order Cancelled*\n\nHi ${name}, your order #${orderNumber}${biz} has been cancelled. If you have questions, please reach out to us.`;
    default:
      return null;
  }
}

export async function sendOrderStatusWhatsAppNotification({
  orderId,
  newStatus,
  previousStatus,
  driverName: explicitDriverName,
  driverPhone: explicitDriverPhone,
}: SendOrderStatusNotificationParams): Promise<boolean> {
  // If status did not actually change, no notification needed
  if (previousStatus && previousStatus === newStatus) {
    return false;
  }

  try {
    const supabase = createServiceRoleClient();

    // 1. Fetch order details
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, order_number, customer_name, customer_phone, business_id, assigned_driver_id")
      .eq("id", orderId)
      .single();

    if (orderError || !order || !order.customer_phone) {
      console.log(`[whatsapp-notification] Order ${orderId} not found or has no customer phone.`);
      return false;
    }

    // 2. Resolve driver name & phone if assigned and not explicitly passed
    let driverName = explicitDriverName;
    let driverPhone = explicitDriverPhone;
    if ((!driverName || !driverPhone) && order.assigned_driver_id) {
      const { data: driver } = await supabase
        .from("drivers")
        .select("name, phone_number, whatsapp_number")
        .eq("id", order.assigned_driver_id)
        .single();
      if (driver) {
        if (!driverName) driverName = driver.name;
        if (!driverPhone) driverPhone = driver.phone_number || driver.whatsapp_number;
      }
    }

    // 3. Fetch business details
    let businessName: string | null = null;
    let businessTwilioNumber: string | null = null;

    if (order.business_id) {
      const { data: business } = await supabase
        .from("businesses")
        .select("name, twilio_number")
        .eq("id", order.business_id)
        .single();
      if (business) {
        businessName = business.name;
        businessTwilioNumber = business.twilio_number;
      }
    }

    // 4. Format message
    const messageBody = formatOrderStatusMessage({
      status: newStatus,
      customerName: order.customer_name,
      orderNumber: order.order_number,
      businessName,
      driverName,
      driverPhone,
    });

    if (!messageBody) {
      return false;
    }

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || businessTwilioNumber;

    if (!accountSid || !authToken || !fromNumber) {
      console.log(
        `[whatsapp-notification] (Twilio credentials/number missing for order #${order.order_number}) Notification content:\n${messageBody}`
      );
      return false;
    }

    // 5. Send Twilio message
    const twilioModule = await import("twilio");
    const twilioClient = (twilioModule.default || twilioModule) as (
      sid: string,
      token: string
    ) => import("twilio").Twilio;

    const client = twilioClient(accountSid, authToken);
    await client.messages.create({
      body: messageBody,
      from: whatsappAddr(fromNumber),
      to: whatsappAddr(order.customer_phone),
    });

    console.log(
      `[whatsapp-notification] Outbound WhatsApp notification (${newStatus}) sent to ${order.customer_phone} for order #${order.order_number}`
    );
    return true;
  } catch (err) {
    console.error(`[whatsapp-notification] Error sending status notification for order ${orderId}:`, err);
    return false;
  }
}
