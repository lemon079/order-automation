import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { getSupabaseAdmin } from "../supabase";
import { geocodeAddress } from "@repo/shared/geo";

export const createOrderTool = (businessId: string, phoneNumber: string) => {
  return new DynamicStructuredTool({
    name: "create_order",
    description: "Creates an order for the user and saves it to the database. Call this ONLY when the user has confirmed their final order details including items, quantities, and addresses. Do not call this if the user is just asking questions.",
    schema: z.object({
      customerName: z.string().optional().describe("The name of the customer"),
      pickupAddress: z.string().optional().describe("The pickup address (if applicable)"),
      dropoffAddress: z.string().describe("The delivery/dropoff address"),
      items: z.array(z.object({
        name: z.string().describe("Name of the item"),
        quantity: z.number().describe("Quantity of the item"),
        notes: z.string().optional().describe("Special instructions for this item")
      })).describe("List of items to order"),
      specialInstructions: z.string().optional().describe("Special instructions for the entire order")
    }),
    func: async (input) => {
      try {
        const supabase = getSupabaseAdmin();

        // 1. Get or create customer record
        let customerId: string;
        const { data: existingCustomer, error: findError } = await supabase
          .from("customers")
          .select("id, order_count")
          .eq("business_id", businessId)
          .eq("phone_number", phoneNumber)
          .maybeSingle();

        if (findError) {
          console.warn("Error finding customer, creating new one:", findError);
        }

        if (existingCustomer) {
          customerId = existingCustomer.id;
          const newCount = (existingCustomer.order_count || 0) + 1;
          await supabase.from("customers").update({ order_count: newCount }).eq("id", customerId);
        } else {
          const { data: newCustomer, error: insertCustomerError } = await supabase
            .from("customers")
            .insert({
              business_id: businessId,
              phone_number: phoneNumber,
              name: input.customerName || "WhatsApp Customer",
              order_count: 1,
            })
            .select("id")
            .single();

          if (insertCustomerError) throw new Error(insertCustomerError.message);
          customerId = newCustomer.id;
        }

        // 2. Geocode the drop-off so the order carries a real location, not
        //    just free text. A null result (bad address / no key) leaves the
        //    order as text_only rather than blocking it here.
        const geo = await geocodeAddress(input.dropoffAddress);

        // 3. Insert the main order
        const { data: order, error: insertOrderError } = await supabase
          .from("orders")
          .insert({
            business_id: businessId,
            customer_id: customerId,
            customer_name: input.customerName || "WhatsApp Customer",
            customer_phone: phoneNumber,
            pickup_address: input.pickupAddress || "Not Provided",
            dropoff_address: input.dropoffAddress || "Not Provided",
            dropoff_lat: geo?.lat ?? null,
            dropoff_lng: geo?.lng ?? null,
            dropoff_place_id: geo?.placeId ?? null,
            dropoff_source: geo ? "geocoded" : "text_only",
            dropoff_precision: geo?.precision ?? null,
            items: input.items || [],
            special_instructions: input.specialInstructions,
            status: "pending",
          })
          .select("id")
          .single();

        if (insertOrderError) throw new Error(insertOrderError.message);

        const orderId = order.id;

        // 3. Insert individual order items
        if (input.items && input.items.length > 0) {
          const itemsToInsert = input.items.map((item) => ({
            order_id: orderId,
            item_name: item.name,
            quantity: item.quantity,
            unit_notes: item.notes || null,
          }));

          const { error: insertItemsError } = await supabase
            .from("order_items")
            .insert(itemsToInsert);

          if (insertItemsError) console.error("Error inserting items:", insertItemsError);
        }

        return `Successfully created order! The order ID is ${orderId}. Please inform the user that their order has been placed successfully and provide them with a summary.`;
      } catch (err: any) {
        console.error("Tool execution error:", err);
        return `Failed to create order due to an error: ${err.message}. Please ask the user to try again later.`;
      }
    }
  });
};
