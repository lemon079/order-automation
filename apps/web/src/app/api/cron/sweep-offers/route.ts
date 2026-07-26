import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";

// POST/GET /api/cron/sweep-offers - Sweeps expired unresponded offers and calls resolve_offer(id, 'timed_out')
export async function GET(request: NextRequest) {
  return handleSweep(request);
}

export async function POST(request: NextRequest) {
  return handleSweep(request);
}

async function handleSweep(request: NextRequest) {
  try {
    // Optional secret verification for production cron triggers
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("Authorization");
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized cron execution" }, { status: 401 });
    }

    const supabase = createServiceRoleClient();
    const nowISO = new Date().toISOString();

    // Query expired offers with no response yet
    const { data: expiredOffers, error } = await supabase
      .from("order_offers")
      .select("id, order_id, driver_id")
      .is("responded_at", null)
      .lt("expires_at", nowISO);

    if (error) {
      console.error("[Cron Sweep] Error querying expired offers:", error);
      return NextResponse.json({ error: "Failed to query expired offers" }, { status: 500 });
    }

    if (!expiredOffers || expiredOffers.length === 0) {
      return NextResponse.json({ swept: 0, message: "No expired offers found." });
    }

    let sweptCount = 0;
    for (const offer of expiredOffers) {
      const { data: success, error: rpcErr } = await supabase.rpc("resolve_offer", {
        p_offer_id: offer.id,
        p_response: "timed_out",
      });

      if (rpcErr) {
        console.error(`[Cron Sweep] Error resolving expired offer ${offer.id}:`, rpcErr);
      } else if (success) {
        sweptCount++;
      }
    }

    console.log(`[Cron Sweep] Successfully swept ${sweptCount} expired offers.`);
    return NextResponse.json({ swept: sweptCount, total_expired: expiredOffers.length });
  } catch (error) {
    console.error("[Cron Sweep] Server error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
