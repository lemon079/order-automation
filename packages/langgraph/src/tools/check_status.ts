import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { getSupabaseAdmin } from "../supabase";

export const checkOrderStatusTool = (businessId: string, phoneNumber: string) => {
  return new DynamicStructuredTool({
    name: "check_order_status",
    description: "Check the status of a customer's order. Use this when the user asks 'where is my order' or 'what is the status of my order'.",
    schema: z.object({
      orderId: z.string().optional().describe("The ID or order number if provided by the user, otherwise checks the most recent order"),
    }),
    func: async (input) => {
      try {
        const supabase = getSupabaseAdmin();
        
        let query = supabase
          .from("orders")
          .select("id, order_number, status, created_at, assigned_driver_id, businesses(name)")
          .eq("business_id", businessId)
          .eq("customer_phone", phoneNumber)
          .order("created_at", { ascending: false });

        if (input.orderId) {
            // Try matching either order_number or the uuid
            if (!isNaN(Number(input.orderId))) {
               query = query.eq("order_number", Number(input.orderId));
            } else {
               query = query.eq("id", input.orderId);
            }
        }

        const { data, error } = await query.limit(1).maybeSingle();

        if (error) throw new Error(error.message);

        if (!data) {
          return "No active or recent orders found for this phone number.";
        }

        const date = new Date(data.created_at).toLocaleString();
        let message = `Order #${data.order_number} placed at ${date} is currently in status: *${data.status}*.`;

        if (data.status === "in_transit" || data.status === "assigned") {
            message += `\nYour order has been assigned to a driver and will be with you shortly.`;
        }

        return message;
      } catch (err: any) {
        console.error("Tool execution error:", err);
        return `Failed to check order status due to an error: ${err.message}.`;
      }
    }
  });
};
