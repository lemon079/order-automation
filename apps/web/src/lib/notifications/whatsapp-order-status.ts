import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { type OrderStatus } from "@repo/shared";
import { toWhatsAppAddress } from "@repo/shared/phone";

export interface SendOrderStatusNotificationParams {
  orderId: string;
  newStatus: OrderStatus;
  previousStatus?: OrderStatus;
  driverName?: string;
  driverPhone?: string;
}

type TwilioFactory = (sid: string, token: string) => import("twilio").Twilio;

let cachedTwilio: { key: string; client: import("twilio").Twilio } | null = null;

async function getTwilioClient(
  accountSid: string,
  authToken: string,
): Promise<import("twilio").Twilio> {
  const key = `${accountSid}:${authToken}`;
  if (cachedTwilio && cachedTwilio.key === key) {
    return cachedTwilio.client;
  }

  const twilioModule = await import("twilio");
  const factory = (twilioModule.default || twilioModule) as TwilioFactory;
  const client = factory(accountSid, authToken);
  cachedTwilio = { key, client };
  return client;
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
  if (previousStatus && previousStatus === newStatus) {
    return false;
  }

  try {
    const supabase = createServiceRoleClient();

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, order_number, customer_name, customer_phone, business_id, assigned_driver_id")
      .eq("id", orderId)
      .single();

    if (orderError || !order || !order.customer_phone) {
      console.log(`[whatsapp-notification] Order ${orderId} not found or has no customer phone.`);
      return false;
    }

    const needsDriverLookup =
      newStatus === "assigned" &&
      Boolean(order.assigned_driver_id) &&
      (!explicitDriverName || !explicitDriverPhone);

    const [driverResult, businessResult] = await Promise.all([
      needsDriverLookup
        ? supabase
            .from("drivers")
            .select("name, phone_number, whatsapp_number")
            .eq("id", order.assigned_driver_id!)
            .single()
        : Promise.resolve({ data: null }),
      order.business_id
        ? supabase
            .from("businesses")
            .select("name, twilio_number")
            .eq("id", order.business_id)
            .single()
        : Promise.resolve({ data: null }),
    ]);

    let driverName = explicitDriverName;
    let driverPhone = explicitDriverPhone;
    if (driverResult.data) {
      if (!driverName) driverName = driverResult.data.name;
      if (!driverPhone) {
        driverPhone =
          driverResult.data.phone_number || driverResult.data.whatsapp_number;
      }
    }

    const businessName = businessResult.data?.name ?? null;
    const businessTwilioNumber = businessResult.data?.twilio_number ?? null;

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
    const fromNumber = businessTwilioNumber || process.env.TWILIO_WHATSAPP_NUMBER;

    if (!accountSid || !authToken || !fromNumber) {
      console.log(
        `[whatsapp-notification] Skipping (${newStatus}) for order #${order.order_number}: Twilio credentials or sender number missing.`
      );
      return false;
    }

    const fromAddress = toWhatsAppAddress(fromNumber);
    const toAddress = toWhatsAppAddress(order.customer_phone);
    if (!fromAddress || !toAddress) {
      console.warn(
        `[whatsapp-notification] Invalid WhatsApp address for order #${order.order_number}; skipping.`
      );
      return false;
    }

    const client = await getTwilioClient(accountSid, authToken);
    await client.messages.create({
      body: messageBody,
      from: fromAddress,
      to: toAddress,
    });

    console.log(
      `[whatsapp-notification] Outbound WhatsApp notification (${newStatus}) sent for order #${order.order_number}`
    );
    return true;
  } catch (err) {
    console.error(`[whatsapp-notification] Error sending status notification for order ${orderId}:`, err);
    return false;
  }
}
