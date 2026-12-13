import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { verifyActiveDriverRequest } from "@/lib/auth/driver-auth";

// GET /api/driver/offers - List active open offers for the authenticated driver
export async function GET(request: NextRequest) {
  try {
    const driver = await verifyActiveDriverRequest(request);

    if (!driver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();

    // Query unresponded offers that have not expired yet
    const { data: offers, error } = await supabase
      .from("order_offers")
      .select(`
        id,
        order_id,
        rank,
        offered_at,
        expires_at,
        orders (
          id,
          order_number,
          customer_name,
          dropoff_address,
          total_amount,
          special_instructions
        )
      `)
      .eq("driver_id", driver.driverId)
      .is("responded_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("offered_at", { ascending: false });

    if (error) {
      console.error("[Driver Offers API] Database error:", error);
      return NextResponse.json(
        { error: "Failed to fetch offers" },
        { status: 500 },
      );
    }

    return NextResponse.json(offers || []);
  } catch (error) {
    console.error("[Driver Offers API] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
