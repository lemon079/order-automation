import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { verifyActiveDriverRequest } from "@/lib/auth/driver-auth";

const statusPatchSchema = z.object({
  is_active: z.boolean(),
});

export async function GET(request: NextRequest) {
  try {
    const authDriver = await verifyActiveDriverRequest(request);

    if (!authDriver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();
    const { data: driver, error } = await supabase
      .from("drivers")
      .select("is_active, name, phone_number, whatsapp_number")
      .eq("id", authDriver.driverId)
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
    const driver = await verifyActiveDriverRequest(request);

    if (!driver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    const parsed = statusPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "is_active parameter must be a boolean" },
        { status: 400 },
      );
    }

    const { is_active } = parsed.data;
    const supabase = createServiceRoleClient();

    const { data: updatedDriver, error } = await supabase
      .from("drivers")
      .update({ is_active })
      .eq("id", driver.driverId)
      .eq("is_disabled", false)
      .select("is_active")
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
