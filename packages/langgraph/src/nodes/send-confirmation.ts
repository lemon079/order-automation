import { CallIntakeStateType } from "../state";
import { getSupabaseAdmin } from "../supabase";
import { AIMessage } from "@langchain/core/messages";

/**
 * LangGraph node to prepare the final WhatsApp confirmation message to the customer.
 */
export async function sendConfirmationNode(
  state: CallIntakeStateType,
): Promise<Partial<CallIntakeStateType>> {
  try {
    const extraction = state.extraction;
    const assignedDriverId = state.assigned_driver_id;
    const supabase = getSupabaseAdmin();

    let driverInfoText = "";

    // 1. If a driver was assigned, fetch their details to include in the confirmation
    if (assignedDriverId) {
      const { data: driver, error: driverError } = await supabase
        .from("drivers")
        .select("name, phone_number")
        .eq("id", assignedDriverId)
        .single();

      if (driverError) {
        console.error("[sendConfirmationNode] Error fetching driver details:", driverError);
      }

      if (driver) {
        driverInfoText = `\n\n🚴 *Driver Assigned:* ${driver.name} (${driver.phone_number})`;
      }
    } else {
      driverInfoText = `\n\n🚴 *Driver Assignment:* We are currently assigning a delivery driver and will notify you once dispatched.`;
    }

    // 2. Format items list
    const itemsList = extraction?.items
      ?.map((item) => `- ${item.name} x${item.quantity}`)
      .join("\n") || "No items extracted";

    // 3. Compile customer confirmation message
    const customerName = extraction?.customerName || "Customer";
    const replyText = `🎉 *Order Confirmed!*

Hi ${customerName}, your order has been received and processed.

📋 *Order Summary:*
${itemsList}

📍 *Delivery Address:*
${extraction?.dropoffAddress || "Not Provided"}${driverInfoText}

Thank you for ordering! 🌸`;

    return {
      reply_text: replyText,
      messages: [new AIMessage(replyText)],
      currentStep: "confirmed",
    };
  } catch (err: any) {
    console.error("[sendConfirmationNode] Unexpected error:", err);
    return {
      currentStep: "error",
      error: err.message || "Unknown error sending confirmation",
    };
  }
}
