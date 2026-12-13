import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getBusinessIdForOrg,
  requireOrgMembership,
} from "@/lib/auth/org-access";

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawOrgId = searchParams.get("orgId");
    const rawBusinessId = searchParams.get("businessId");

    const orgIdResult = uuidSchema.safeParse(rawOrgId);
    if (!orgIdResult.success) {
      return NextResponse.json(
        { error: "A valid orgId UUID query parameter is required" },
        { status: 400 },
      );
    }
    const orgId = orgIdResult.data;

    let requestedBusinessId: string | undefined;
    if (rawBusinessId) {
      const bizResult = uuidSchema.safeParse(rawBusinessId);
      if (!bizResult.success) {
        return NextResponse.json(
          { error: "Invalid businessId UUID query parameter" },
          { status: 400 },
        );
      }
      requestedBusinessId = bizResult.data;
    }

    const access = await requireOrgMembership(orgId);
    if (!access.authorized) {
      return NextResponse.json(
        { error: access.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
        { status: access.reason === "unauthenticated" ? 401 : 403 },
      );
    }
    const { supabase } = access;

    let scopedBusinessId: string | null = null;
    if (requestedBusinessId) {
      const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("id", requestedBusinessId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (!business) {
        return NextResponse.json(
          { error: "Business does not belong to this organization" },
          { status: 403 },
        );
      }
      scopedBusinessId = business.id;
    } else {
      scopedBusinessId = await getBusinessIdForOrg(orgId, supabase);
    }

    if (!scopedBusinessId) {
      return NextResponse.json({ drivers: [] });
    }

    // Explicit columns — never ship the bcrypt pin_hash to clients.
    const { data: drivers, error } = await supabase
      .from("drivers")
      .select(
        "id, business_id, name, phone_number, whatsapp_number, is_active, active_order_count, created_at",
      )
      .eq("business_id", scopedBusinessId)
      .eq("is_active", true)
      .eq("is_disabled", false);

    if (error) {
      console.error("[Drivers API] Database error:", error);
      return NextResponse.json(
        { error: "Failed to fetch drivers" },
        { status: 500 },
      );
    }

    return NextResponse.json({ drivers });
  } catch (error) {
    console.error("[Drivers API] Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
