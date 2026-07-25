import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerClient();

    // Check authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const orgId = searchParams.get("orgId");
    const businessId = searchParams.get("businessId");

    // Explicit columns — never ship the bcrypt pin_hash to clients.
    let query = supabase
      .from("drivers")
      .select("id, business_id, name, phone_number, whatsapp_number, is_active, active_order_count, created_at")
      .eq("is_active", true);

    if (orgId) {
      const access = await requireOrgMembership(orgId);
      if (!access.authorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      // Prefer the caller's business. Falling back to "the org's first
      // business" is only correct for single-business orgs — and the fallback
      // must be ordered and limited, because .maybeSingle() over an org with
      // two businesses raises PGRST116 and silently yields no drivers at all.
      let scopedBusinessId: string | null = null;

      if (businessId) {
        const { data: business } = await supabase
          .from("businesses")
          .select("id")
          .eq("id", businessId)
          .eq("organization_id", orgId)
          .maybeSingle();
        scopedBusinessId = business?.id ?? null;
      } else {
        const { data: business } = await supabase
          .from("businesses")
          .select("id")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        scopedBusinessId = business?.id ?? null;
      }

      if (!scopedBusinessId) {
        return NextResponse.json({ drivers: [] });
      }

      query = query.eq("business_id", scopedBusinessId);
    }

    const { data: drivers, error } = await query;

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
