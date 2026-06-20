import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { verifyDriverToken } from "@/lib/auth/driver-jwt";

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("Authorization");
    const driverToken = await verifyDriverToken(authHeader);

    if (!driverToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();
    const { data: driver, error } = await supabase
      .from("drivers")
      .select("is_active, name, phone_number, whatsapp_number")
      .eq("id", driverToken.driverId)
      .single();

    if (error) {
      console.error("[Driver Status GET] Error fetching driver:", error);
      return NextResponse.json({ error: "Driver not found" }, { status: 404 });
    }

    return NextResponse.json(driver);
  } catch (error) {
    console.error("[Driver Status GET] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authHeader = request.headers.get("Authorization");
    const driver = await verifyDriverToken(authHeader);

    if (!driver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { is_active } = body;

    if (typeof is_active !== "boolean") {
      return NextResponse.json(
        { error: "is_active parameter must be a boolean" },
        { status: 400 },
      );
    }

    const supabase = createServiceRoleClient();

    // Update the driver's active status
    const { data: updatedDriver, error } = await supabase
      .from("drivers")
      .update({ is_active })
      .eq("id", driver.driverId)
      .select()
      .single();

    if (error) {
      console.error("[Driver Status API] Database error:", error);
      return NextResponse.json(
        { error: "Failed to update status in database" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      is_active: updatedDriver.is_active,
    });
  } catch (error) {
    console.error("[Driver Status API] Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
