import { NextRequest, NextResponse } from "next/server";
import {
  createClient as createServerClient,
  createServiceRoleClient,
} from "@repo/shared/supabase/server";
import {
  TablesInsert,
  createOrderSchema,
  geocodeAddress,
} from "@repo/shared";
import {
  getBusinessIdForOrg,
  requireOrgMembership,
} from "@/lib/auth/org-access";

/** The order_status enum values, for validating untrusted query params. */
const ORDER_STATUS_VALUES = [
  "pending", "confirmed", "assigned", "picked_up",
  "in_transit", "delivered", "cancelled", "needs_attention",
] as const;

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

    // Resolve business scope from orgId ONLY — never trust a client-supplied
    // business_id. It flows into the service-role reserve_stock RPC below, so
    // accepting it from the body would let a caller reserve another tenant's stock.
    const orgId = body.orgId as string | undefined;
    if (!orgId) {
      return NextResponse.json({ error: "orgId is required" }, { status: 400 });
    }
    let businessId: string | undefined;

    // The shared Zod schema is the single validator for every order write path.
    // Strip routing-only keys, then validate the location + order fields here so
    // a hand-crafted request can't bypass the client-side form validation.
    const orderBody: Record<string, unknown> = { ...sanitizedBody };
    delete orderBody.orgId;
    delete orderBody.business_id;
    const parsed = createOrderSchema.safeParse(orderBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid order data",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 },
      );
    }
    const orderData = parsed.data;

    if (orgId) {
      // Parallelize checking membership and fetching the business ID
      const [access, fetchedBusinessId] = await Promise.all([
        requireOrgMembership(orgId),
        getBusinessIdForOrg(orgId)
      ]);

      if (!access.authorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      businessId = fetchedBusinessId ?? undefined;
    }

    // Resolve the structured drop-off location. If the form already pinned it
    // (manual_pin), trust those coordinates; otherwise geocode the typed address
    // server-side, recording 'geocoded' on success or 'text_only' when nothing
    // matched (or no geocoder is configured) so existing flows keep working.
    let dropoffLocation: {
      dropoff_lat: number | null;
      dropoff_lng: number | null;
      dropoff_place_id: string | null;
      dropoff_source: string;
      dropoff_precision: string | null;
    };
    if (orderData.dropoff_lat != null && orderData.dropoff_lng != null) {
      dropoffLocation = {
        dropoff_lat: orderData.dropoff_lat,
        dropoff_lng: orderData.dropoff_lng,
        dropoff_place_id: orderData.dropoff_place_id ?? null,
        dropoff_source: orderData.dropoff_source ?? "manual_pin",
        dropoff_precision: orderData.dropoff_precision ?? null,
      };
    } else {
      const geo = await geocodeAddress(orderData.dropoff_address);
      dropoffLocation = {
        dropoff_lat: geo?.lat ?? null,
        dropoff_lng: geo?.lng ?? null,
        dropoff_place_id: geo?.placeId ?? null,
        dropoff_source: geo ? "geocoded" : "text_only",
        dropoff_precision: geo?.precision ?? null,
      };
    }

    const orderFields: Record<string, unknown> = {
      ...orderData,
      ...dropoffLocation,
    };

    // Reserve stock BEFORE inserting the order. reserve_stock checks and
    // decrements in one conditional UPDATE per product, so concurrent orders
    // can't both pass the check and oversell. Reserving first means a
    // shortfall aborts cleanly with no order row to unwind.
    const stockItems = Array.isArray(orderFields.items)
      ? (orderFields.items as { product_id?: string; quantity?: number }[])
          .filter((i) => i.product_id && i.quantity)
          .map((i) => ({ product_id: i.product_id, quantity: i.quantity }))
      : [];

    const admin = createServiceRoleClient();

    // Which lot each unit came from. Needed to hand back exactly what we took
    // if the insert fails, and to record the dispensed batch on the order.
    type StockAllocation = {
      product_id: string;
      batch_id: string | null;
      batch_number?: string;
      expiry_date?: string;
      quantity: number;
    };
    let allocation: StockAllocation[] = [];

    if (stockItems.length > 0) {
      if (!businessId) {
        return NextResponse.json(
          { error: "business_id is required to reserve stock" },
          { status: 400 },
        );
      }
      const { data: allocData, error: stockError } = await admin.rpc("reserve_stock", {
        p_business_id: businessId,
        p_items: stockItems,
      });
      if (stockError) {
        // Out-of-stock is a client-correctable condition, not a server fault.
        return NextResponse.json({ error: stockError.message }, { status: 409 });
      }
      allocation = Array.isArray(allocData) ? (allocData as StockAllocation[]) : [];
    }

    // Attach the dispensed lots to each line so batch traceability does not
    // depend on which channel created the order.
    if (allocation.length > 0 && Array.isArray(orderFields.items)) {
      const byProduct = new Map<string, StockAllocation[]>();
      for (const a of allocation) {
        if (!a.batch_id) continue;
        byProduct.set(a.product_id, [...(byProduct.get(a.product_id) ?? []), a]);
      }
      orderFields.items = (orderFields.items as { product_id?: string }[]).map((i) =>
        i.product_id && byProduct.has(i.product_id)
          ? { ...i, batches: byProduct.get(i.product_id) }
          : i,
      ) as typeof orderFields.items;
    }

    // Insert order
    const { data, error } = await supabase
      .from("orders")
      .insert([
        {
          ...orderFields,
          business_id: businessId ?? null,
          status: "pending",
        } as TablesInsert<"orders">,
      ])
      .select()
      .single();

    if (error) {
      console.error("Database error:", error);
      // Compensate: PostgREST gives us no cross-statement transaction, so hand
      // the reserved stock back rather than leaking it.
      if (stockItems.length > 0 && businessId) {
        const { error: restoreError } = await admin.rpc("restore_stock", {
          p_business_id: businessId,
          p_allocation: allocation,
        });
        if (restoreError) {
          console.error(
            "Failed to restore stock after order insert failed:",
            restoreError,
          );
        }
      }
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
    const date = searchParams.get("date");
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = parseInt(searchParams.get("offset") || "0");

    if (!orgId) {
      return NextResponse.json(
        { error: "orgId query parameter is required" },
        { status: 400 },
      );
    }

    // Parallelize access check and business resolution
    const [access, businessId] = await Promise.all([
      requireOrgMembership(orgId),
      getBusinessIdForOrg(orgId)
    ]);

    if (!access.authorized) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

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

    // Filter by status if provided. `status` is an enum column now, so an
    // unrecognised value is rejected here rather than failing in Postgres.
    if (status) {
      if (!(ORDER_STATUS_VALUES as readonly string[]).includes(status)) {
        return NextResponse.json(
          { error: `Invalid status "${status}"`, allowed: ORDER_STATUS_VALUES },
          { status: 400 },
        );
      }
      query = query.eq("status", status as (typeof ORDER_STATUS_VALUES)[number]);
    }

    // Filter by date if provided
    if (date) {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      query = query
        .gte("created_at", startOfDay.toISOString())
        .lte("created_at", endOfDay.toISOString());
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
