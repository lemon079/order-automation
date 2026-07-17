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

    let query = supabase.from("drivers").select("*").eq("is_active", true);

    if (orgId) {
      // Parallelize checking membership and fetching the business
      const [access, { data: business }] = await Promise.all([
        requireOrgMembership(orgId),
        supabase
          .from("businesses")
          .select("id")
          .eq("organization_id", orgId)
          .maybeSingle()
      ]);

      if (!access.authorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      if (business) {
        query = query.eq("business_id", business.id);
      } else {
        return NextResponse.json({ drivers: [] });
      }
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
