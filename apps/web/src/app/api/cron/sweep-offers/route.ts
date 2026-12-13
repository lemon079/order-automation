import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";

const SWEEP_LIMIT = 100;
const BATCH_SIZE = 5;

function isAuthorizedCron(authHeader: string | null, cronSecret: string): boolean {
  if (!authHeader) return false;
  const expected = Buffer.from(`Bearer ${cronSecret}`, "utf8");
  const actual = Buffer.from(authHeader, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

// POST/GET /api/cron/sweep-offers - Sweeps expired unresponded offers and calls resolve_offer(id, 'timed_out')
export async function GET(request: NextRequest) {
  return handleSweep(request);
}

export async function POST(request: NextRequest) {
  return handleSweep(request);
}

async function handleSweep(request: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error("[Cron Sweep] CRON_SECRET is not configured.");
      return NextResponse.json({ error: "Cron endpoint not configured" }, { status: 500 });
    }

    const authHeader = request.headers.get("Authorization");
    if (!isAuthorizedCron(authHeader, cronSecret)) {
      return NextResponse.json({ error: "Unauthorized cron execution" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();
    const nowISO = new Date().toISOString();

    const { data: expiredOffers, error } = await supabase
      .from("order_offers")
      .select("id, order_id, driver_id")
      .is("responded_at", null)
      .lt("expires_at", nowISO)
      .limit(SWEEP_LIMIT);

    if (error) {
      console.error("[Cron Sweep] Error querying expired offers:", error);
      return NextResponse.json({ error: "Failed to query expired offers" }, { status: 500 });
    }

    if (!expiredOffers || expiredOffers.length === 0) {
      return NextResponse.json({ swept: 0, message: "No expired offers found." });
    }

    let sweptCount = 0;
    for (let i = 0; i < expiredOffers.length; i += BATCH_SIZE) {
      const batch = expiredOffers.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (offer) => {
          const { data: success, error: rpcErr } = await supabase.rpc("resolve_offer", {
            p_offer_id: offer.id,
            p_response: "timed_out",
          });

          if (rpcErr) {
            console.error(`[Cron Sweep] Error resolving expired offer ${offer.id}:`, rpcErr);
            return false;
          }
          return Boolean(success);
        }),
      );
      sweptCount += results.filter(Boolean).length;
    }

    console.log(`[Cron Sweep] Successfully swept ${sweptCount} expired offers.`);
    return NextResponse.json({ swept: sweptCount, total_expired: expiredOffers.length });
  } catch (error) {
    console.error("[Cron Sweep] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
