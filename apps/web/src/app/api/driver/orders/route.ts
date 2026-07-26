import { NextRequest, NextResponse } from "next/server";
import type { Database } from "@repo/shared";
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

    // Read filter param (default to 'active')
    const filter = request.nextUrl.searchParams.get("filter") || "active";
    const isCompleted = filter === "completed";
    
    const statuses: Database["public"]["Enums"]["order_status"][] = isCompleted
      ? ["delivered", "cancelled"]
      : ["assigned", "in_transit"];

    // Fetch orders assigned to this driver
    let query = supabase
      .from("orders")
      .select("*")
      .eq("assigned_driver_id", driver.driverId)
      .in("status", statuses)
      .order("created_at", { ascending: false });

    if (isCompleted) {
      query = query.limit(50);
    }

    const { data: orders, error } = await query;
    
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
