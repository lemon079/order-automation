import { CallIntakeStateType } from "../state";
import { getSupabaseAdmin } from "../supabase";

/**
 * LangGraph node to identify the best delivery driver using a "fewest active orders" workload algorithm
 * and assign them to the order.
 */
export async function assignDriverNode(
  state: CallIntakeStateType,
): Promise<Partial<CallIntakeStateType>> {
  try {
    const orderId = state.order_id;
    if (!orderId) {
      throw new Error("No order_id found in state to assign driver to");
    }

    const businessId = state.business_id;
    if (!businessId) {
      throw new Error("Missing business_id in state");
    }

    const supabase = getSupabaseAdmin();

    // 1. Find the active driver for this business with the lowest active workload
    const { data: drivers, error: driverQueryError } = await supabase
      .from("drivers")
      .select("id, name, active_order_count")
      .eq("business_id", businessId)
      .eq("is_active", true)
      .order("active_order_count", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(1);

    if (driverQueryError) {
      throw new Error(`Failed to query active drivers: ${driverQueryError.message}`);
    }

    // 2. If no active drivers are found, leave the order unassigned (pending status)
    if (!drivers || drivers.length === 0) {
      console.warn(`[assignDriverNode] No active drivers available for business ${businessId}. Order ${orderId} remains pending.`);
      return {
        assigned_driver_id: null,
        currentStep: "driver_assigned_none",
      };
    }

    const assignedDriver = drivers[0];
    const assignedDriverId = assignedDriver.id;

    // 3. Update the order with driver assignment and update status to 'assigned'
    const { error: updateOrderError } = await supabase
      .from("orders")
      .update({
        assigned_driver_id: assignedDriverId,
        status: "assigned",
      })
      .eq("id", orderId);

    if (updateOrderError) {
      throw new Error(`Failed to assign driver to order: ${updateOrderError.message}`);
    }

    // 4. Create an audit trail assignment record
    const { error: insertAssignmentError } = await supabase
      .from("assignments")
      .insert({
        order_id: orderId,
        driver_id: assignedDriverId,
      });

    if (insertAssignmentError) {
      console.error("[assignDriverNode] Error inserting audit assignment record:", insertAssignmentError);
      // We don't throw here as the main order was already successfully updated
    }

    console.log(`[assignDriverNode] Successfully assigned driver ${assignedDriver.name} (${assignedDriverId}) to order ${orderId}`);

    return {
      assigned_driver_id: assignedDriverId,
      currentStep: "driver_assigned",
    };
  } catch (err: any) {
    console.error("[assignDriverNode] Unexpected error:", err);
    return {
      currentStep: "error",
      error: err.message || "Unknown error assigning driver",
    };
  }
}
