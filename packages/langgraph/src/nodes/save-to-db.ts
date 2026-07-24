import { CallIntakeStateType } from "../state";
import { getSupabaseAdmin } from "../supabase";

/**
 * LangGraph node to persist the extracted and validated order to the Supabase database.
 */
export async function saveToDbNode(
  state: CallIntakeStateType,
): Promise<Partial<CallIntakeStateType>> {
  try {
    const extraction = state.extraction;
    if (!extraction) {
      throw new Error("No order extraction found to save to database");
    }

    const businessId = state.business_id;
    if (!businessId) {
      throw new Error("Missing business_id in state");
    }

    const phoneNumber = state.phone_number;
    if (!phoneNumber) {
      throw new Error("Missing phone_number in state");
    }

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
      console.error("[saveToDbNode] Error finding customer:", findError);
    }

    if (existingCustomer) {
      customerId = existingCustomer.id;
      // Increment order count manually
      const newCount = (existingCustomer.order_count || 0) + 1;
      const { error: updateCountError } = await supabase
        .from("customers")
        .update({ order_count: newCount })
        .eq("id", customerId);
      if (updateCountError) {
        console.error("[saveToDbNode] Error updating customer order count:", updateCountError);
      }
    } else {
      const { data: newCustomer, error: insertCustomerError } = await supabase
        .from("customers")
        .insert({
          business_id: businessId,
          phone_number: phoneNumber,
          name: extraction.customerName || "WhatsApp Customer",
          order_count: 1,
        })
        .select("id")
        .single();

      if (insertCustomerError) {
        throw new Error(`Failed to create customer: ${insertCustomerError.message}`);
      }
      customerId = newCustomer.id;
    }

    // 2. Insert the main order.
    //    Attach the structured drop-off location resolved during validation.
    //    When geocoding produced nothing, the location is recorded as
    //    `text_only` so the UI can flag it as unverified.
    const geo = state.dropoffGeo;
    const { data: order, error: insertOrderError } = await supabase
      .from("orders")
      .insert({
        business_id: businessId,
        customer_id: customerId,
        customer_name: extraction.customerName || "WhatsApp Customer",
        customer_phone: phoneNumber,
        pickup_address: extraction.pickupAddress || "Not Provided",
        dropoff_address: extraction.dropoffAddress || "Not Provided",
        dropoff_lat: geo?.lat ?? null,
        dropoff_lng: geo?.lng ?? null,
        dropoff_place_id: geo?.placeId ?? null,
        dropoff_source: geo ? geo.source : "text_only",
        dropoff_precision: geo?.precision ?? null,
        items: extraction.items || [],
        special_instructions: extraction.specialInstructions,
        status: "pending",
      })
      .select("id")
      .single();

    if (insertOrderError) {
      throw new Error(`Failed to insert order: ${insertOrderError.message}`);
    }

    const orderId = order.id;

    // 3. Insert individual order items for normalization
    if (extraction.items && extraction.items.length > 0) {
      const itemsToInsert = extraction.items.map((item) => ({
        order_id: orderId,
        item_name: item.name,
        quantity: item.quantity,
        unit_notes: item.notes || null,
      }));

      const { error: insertItemsError } = await supabase
        .from("order_items")
        .insert(itemsToInsert);

      if (insertItemsError) {
        console.error("[saveToDbNode] Error inserting order items:", insertItemsError);
      }
    }

    return {
      order_id: orderId,
      currentStep: "saved_to_db",
    };
  } catch (err: any) {
    console.error("[saveToDbNode] Unexpected error:", err);
    return {
      currentStep: "error",
      error: err.message || "Unknown error saving to database",
    };
  }
}
