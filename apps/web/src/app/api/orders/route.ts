import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";
import {
  getBusinessIdForOrg,
  requireOrgMembership,
} from "@/lib/auth/org-access";

// Helper function to clean form data - converts empty strings to null
function sanitizeOrderData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === "" || value === undefined) {
      // Skip empty strings and undefined values - let database use defaults
      continue;
    }
    sanitized[key] = value;
  }

  return sanitized;
}

// POST /api/orders - Create new order
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Get Supabase client
    const supabase = await createServerClient();

    // Check authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Sanitize the input data - remove empty strings
    const sanitizedBody = sanitizeOrderData(body);

    // Resolve business scope from orgId when provided
    const orgId = body.orgId as string | undefined;
    let businessId = body.business_id as string | undefined;

    if (orgId) {
      const access = await requireOrgMembership(orgId);
      if (!access.authorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      businessId = (await getBusinessIdForOrg(orgId)) ?? undefined;
    }

    const { orgId: _orgId, ...orderFields } = sanitizedBody as Record<string, unknown>;

    // Insert order
    const { data, error } = await supabase
      .from("orders")
      .insert([
        {
          ...orderFields,
          business_id: businessId ?? null,
          status: "pending",
        },
      ])
      .select()
      .single();

    if (error) {
      console.error("Database error:", error);
      return NextResponse.json(
        { error: "Failed to create order" },
        { status: 500 },
      );
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error("Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// GET /api/orders - List all orders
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
    const status = searchParams.get("status");
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = parseInt(searchParams.get("offset") || "0");

    if (!orgId) {
      return NextResponse.json(
        { error: "orgId query parameter is required" },
        { status: 400 },
      );
    }

    const access = await requireOrgMembership(orgId);
    if (!access.authorized) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const businessId = await getBusinessIdForOrg(orgId);
    if (!businessId) {
      return NextResponse.json({
        orders: [],
        total: 0,
        limit,
        offset,
      });
    }

    let query = supabase
      .from("orders")
      .select("*", { count: "exact" })
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    // Filter by status if provided
    if (status) {
      query = query.eq("status", status);
    }

    const { data, error, count } = await query;

    if (error) {
      console.error("Database error:", error);
      return NextResponse.json(
        { error: "Failed to fetch orders" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      orders: data,
      total: count,
      limit,
      offset,
    });
  } catch (error) {
    console.error("Server error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
