import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@repo/shared/supabase/server";

/**
 * GET /api/health
 *
 * Health check endpoint for monitoring services (UptimeRobot, etc.)
 * Returns 200 if DB is reachable, 503 if not.
 */
export async function GET() {
  const startTime = Date.now();

  try {
    // Use service role to bypass RLS for health check
    const supabase = createServiceRoleClient();

    // Lightweight DB connectivity check
    const { error } = await supabase
      .from("organizations")
      .select("id")
      .limit(1);

    const latencyMs = Date.now() - startTime;

    if (error) {
      console.error("[Health] DB connectivity check failed:", error.message);
      return NextResponse.json(
        {
          status: "error",
          db: "unreachable",
          latency_ms: latencyMs,
          timestamp: new Date().toISOString(),
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      status: "ok",
      db: "connected",
      latency_ms: latencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const latencyMs = Date.now() - startTime;
    console.error("[Health] Unexpected error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      {
        status: "error",
        db: "unreachable",
        latency_ms: latencyMs,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
