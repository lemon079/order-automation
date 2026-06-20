import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { verifyDriverToken } from "@/lib/auth/driver-jwt";

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("Authorization");
    const driver = await verifyDriverToken(authHeader);

    if (!driver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();

    // Fetch active orders assigned to this driver
    const { data: orders, error } = await supabase
      .from("orders")
      .select("*")
      .eq("assigned_driver_id", driver.driverId)
      .in("status", ["assigned", "in_transit"])
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[Driver Orders API] Database error:", error);
      return NextResponse.json(
        { error: "Failed to fetch orders" },
        { status: 500 },
      );
    }

    return NextResponse.json({ orders });
  } catch (error) {
    console.error("[Driver Orders API] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
