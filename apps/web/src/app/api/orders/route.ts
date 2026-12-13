import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import {
  APP_TIME_ZONE,
  TablesInsert,
  createOrderSchema,
  geocodeAddress,
  type OrderItem,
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

const uuidSchema = z.string().uuid();

// Helper function to clean form data - skips empty strings and undefined values
function sanitizeOrderData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === "" || value === undefined) {
      continue;
    }
    sanitized[key] = value;
  }

  return sanitized;
}

/**
 * Merge duplicate product_id lines so reserve_stock receives one summed quantity
 * per product and batch allocations are attached to a single line (preventing
 * double restoration on cancellation).
 */
function mergeDuplicateProductItems(items: OrderItem[]): OrderItem[] {
  const merged: OrderItem[] = [];
  const indexByProduct = new Map<string, number>();

  for (const item of items) {
    if (!item.product_id) {
      merged.push(item);
      continue;
    }
    const existingIdx = indexByProduct.get(item.product_id);
    if (existingIdx === undefined) {
      indexByProduct.set(item.product_id, merged.length);
      merged.push({ ...item });
    } else {
      merged[existingIdx] = {
        ...merged[existingIdx],
        quantity: merged[existingIdx].quantity + item.quantity,
      };
    }
  }

  return merged;
}

/**
 * Parse a `date` query param into Asia/Karachi day bounds (UTC+05:00).
 * Accepts `YYYY-MM-DD` or any valid ISO timestamp; returns null on invalid input.
 */
function parseKarachiDateBounds(
  rawDate: string,
): { startISO: string; endISO: string } | null {
  let ymd: string;
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    ymd = rawDate;
  } else {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: APP_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(parsed);
  }

  const start = new Date(`${ymd}T00:00:00.000+05:00`);
  const end = new Date(`${ymd}T23:59:59.999+05:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }

  return { startISO: start.toISOString(), endISO: end.toISOString() };
}

// POST /api/orders - Create new order
export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: "Request body must be a JSON object" },
        { status: 400 },
      );
    }

    const body = rawBody as Record<string, unknown>;

    const orgIdResult = uuidSchema.safeParse(body.orgId);
    if (!orgIdResult.success) {
      return NextResponse.json(
        { error: "A valid orgId UUID is required" },
        { status: 400 },
      );
    }
    const orgId = orgIdResult.data;

    const requestedBusinessIdRaw =
      body.businessId !== undefined ? body.businessId : body.business_id;
    let requestedBusinessId: string | undefined;
    if (
      requestedBusinessIdRaw !== undefined &&
      requestedBusinessIdRaw !== null &&
      requestedBusinessIdRaw !== ""
    ) {
      const bizResult = uuidSchema.safeParse(requestedBusinessIdRaw);
      if (!bizResult.success) {
        return NextResponse.json(
          { error: "Invalid businessId UUID" },
          { status: 400 },
        );
      }
      requestedBusinessId = bizResult.data;
    }

    // Authenticate and authorize membership with a single Supabase client.
    const access = await requireOrgMembership(orgId);
    if (!access.authorized) {
      return NextResponse.json(
        { error: access.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
        { status: access.reason === "unauthenticated" ? 401 : 403 },
      );
    }
    const { supabase } = access;

    // Resolve business scope against orgId BEFORE any external calls or RPCs.
    let businessId: string | null = null;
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
      businessId = business.id;
    } else {
      businessId = await getBusinessIdForOrg(orgId, supabase);
    }

    // Sanitize and validate the order body via the shared Zod schema.
    const sanitizedBody = sanitizeOrderData(body);
    const orderBody: Record<string, unknown> = { ...sanitizedBody };
    delete orderBody.orgId;
    delete orderBody.businessId;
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

    // Geocode ONLY after org membership, business ownership, and schema validation pass.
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

    const mergedItems = mergeDuplicateProductItems(orderData.items);

    const stockItems = mergedItems
      .filter((i): i is OrderItem & { product_id: string } => Boolean(i.product_id && i.quantity))
      .map((i) => ({ product_id: i.product_id, quantity: i.quantity }));

    const admin = createServiceRoleClient();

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
        if (stockError.code === "P0001") {
          return NextResponse.json({ error: stockError.message }, { status: 409 });
        }
        console.error("[POST /api/orders] reserve_stock error:", stockError);
        return NextResponse.json(
          { error: "Failed to reserve stock" },
          { status: 500 },
        );
      }
      allocation = Array.isArray(allocData) ? (allocData as StockAllocation[]) : [];
    }

    let finalItems: (OrderItem & { batches?: StockAllocation[] })[] = mergedItems;
    if (allocation.length > 0) {
      const byProduct = new Map<string, StockAllocation[]>();
      for (const a of allocation) {
        if (!a.batch_id) continue;
        byProduct.set(a.product_id, [...(byProduct.get(a.product_id) ?? []), a]);
      }
      finalItems = mergedItems.map((i) =>
        i.product_id && byProduct.has(i.product_id)
          ? { ...i, batches: byProduct.get(i.product_id) }
          : i,
      );
    }

    const orderFields: Record<string, unknown> = {
      ...orderData,
      ...dropoffLocation,
      items: finalItems,
    };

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
    const { searchParams } = new URL(request.url);
    const rawOrgId = searchParams.get("orgId");
    const rawBusinessId = searchParams.get("businessId");
    const status = searchParams.get("status");
    const date = searchParams.get("date");

    const rawLimit = Number.parseInt(searchParams.get("limit") ?? "50", 10);
    const limit = Number.isNaN(rawLimit) ? 50 : Math.min(100, Math.max(1, rawLimit));

    const rawOffset = Number.parseInt(searchParams.get("offset") ?? "0", 10);
    const offset = Number.isNaN(rawOffset) ? 0 : Math.max(0, rawOffset);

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

    let businessId: string | null = null;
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
      businessId = business.id;
    } else {
      businessId = await getBusinessIdForOrg(orgId, supabase);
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

    if (status) {
      if (!(ORDER_STATUS_VALUES as readonly string[]).includes(status)) {
        return NextResponse.json(
          { error: `Invalid status "${status}"`, allowed: ORDER_STATUS_VALUES },
          { status: 400 },
        );
      }
      query = query.eq("status", status as (typeof ORDER_STATUS_VALUES)[number]);
    }

    if (date) {
      const bounds = parseKarachiDateBounds(date);
      if (!bounds) {
        return NextResponse.json(
          { error: `Invalid date "${date}"` },
          { status: 400 },
        );
      }
      query = query
        .gte("created_at", bounds.startISO)
        .lte("created_at", bounds.endISO);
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
