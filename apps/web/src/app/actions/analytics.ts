"use server";

import { createClient } from "@repo/shared/supabase/server";

/**
 * Analytics reads go through one RPC (`get_business_analytics`) rather than
 * pulling order rows and aggregating here. Two reasons: the payload stays the
 * same size whether the range covers a week or a year, and the aggregation is
 * one round trip instead of N.
 *
 * The RPC is `security invoker`, so a caller who cannot see the business under
 * RLS gets an empty result rather than another tenant's numbers.
 */

/** median/p90 over one lifecycle stage, in seconds. `n` is the sample size. */
export interface StageStats {
  n: number;
  median: number | null;
  p90: number | null;
}

export interface AnalyticsPayload {
  range: { from: string; to: string };
  funnel: {
    placed: number;
    auto_dispatched: number;
    accepted: number;
    delivered: number;
    cancelled: number;
    needs_attention: number;
    escalated: number;
    straight_through: number;
    escalation_reasons: { reason: string; count: number }[];
  };
  timings: {
    placed_to_offered: StageStats;
    offered_to_accepted: StageStats;
    accepted_to_pickup: StageStats;
    pickup_to_delivered: StageStats;
    end_to_end: StageStats;
  };
  dispatch: {
    offers_sent: number;
    accepted: number;
    declined: number;
    timed_out: number;
    superseded: number;
    pending: number;
    acceptance_rate: number | null;
    response_rate: number | null;
    median_response_seconds: number | null;
    depth_histogram: { rank: number; count: number }[];
  };
  volume: {
    orders: number;
    revenue: number;
    delivery_fees: number;
    avg_order_value: number | null;
    daily: { date: string; orders: number; delivered: number; revenue: number }[];
    payment_split: { method: string; count: number; amount: number }[];
    top_products: { name: string; quantity: number; revenue: number }[];
  };
}

const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const EXPORT_PAGE_SIZE = 1000;

function validateIsoRange(from: string, to: string): void {
  const fromDate = new Date(from);
  const toDate = new Date(to);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new Error("Invalid date range.");
  }
  const spanMs = toDate.getTime() - fromDate.getTime();
  if (spanMs <= 0) {
    throw new Error("End date must be after start date.");
  }
  if (spanMs > MAX_RANGE_MS) {
    throw new Error("Date range cannot exceed 366 days.");
  }
}

/**
 * `from`/`to` are ISO strings; `to` is exclusive, so a "last 7 days" range ends
 * at tomorrow midnight and today's orders are included.
 */
export async function getAnalytics(
  businessId: string,
  from: string,
  to: string,
): Promise<AnalyticsPayload> {
  validateIsoRange(from, to);

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_business_analytics", {
    p_business_id: businessId,
    p_from: from,
    p_to: to,
  });

  if (error) {
    console.error("Failed to fetch analytics:", error);
    throw new Error("Failed to load analytics");
  }

  return data as unknown as AnalyticsPayload;
}

/** One order row as the CSV export writes it. */
export interface ExportRow {
  order_number: number;
  created_at: string;
  status: string;
  customer_name: string | null;
  customer_phone: string | null;
  dropoff_address: string | null;
  payment_method: string;
  payment_status: string;
  total_amount: number | null;
  delivery_fee: number | null;
  escalation_reason: string | null;
  driver_name: string | null;
}

/**
 * Rows behind the export button. Paginates in chunks so exports beyond
 * PostgREST's default 1000-row cap are not silently truncated.
 */
export async function getOrdersForExport(
  businessId: string,
  from: string,
  to: string,
): Promise<ExportRow[]> {
  validateIsoRange(from, to);

  const supabase = await createClient();
  const rows: ExportRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("orders")
      .select(
        `order_number, created_at, status, customer_name, customer_phone,
         dropoff_address, payment_method, payment_status, total_amount,
         delivery_fee, escalation_reason, drivers:assigned_driver_id ( name )`,
      )
      .eq("business_id", businessId)
      .gte("created_at", from)
      .lt("created_at", to)
      .order("created_at", { ascending: false })
      .range(offset, offset + EXPORT_PAGE_SIZE - 1);

    if (error) {
      console.error("Failed to fetch export rows:", error);
      throw new Error("Failed to export orders");
    }

    const page = data ?? [];
    for (const r of page) {
      const rel = r.drivers as unknown as { name: string } | { name: string }[] | null;
      const driver = Array.isArray(rel) ? rel[0] : rel;
      rows.push({
        order_number: r.order_number,
        created_at: r.created_at,
        status: r.status,
        customer_name: r.customer_name,
        customer_phone: r.customer_phone,
        dropoff_address: r.dropoff_address,
        payment_method: r.payment_method,
        payment_status: r.payment_status,
        total_amount: r.total_amount,
        delivery_fee: r.delivery_fee,
        escalation_reason: r.escalation_reason,
        driver_name: driver?.name ?? null,
      });
    }

    if (page.length < EXPORT_PAGE_SIZE) {
      break;
    }
    offset += EXPORT_PAGE_SIZE;
  }

  return rows;
}
