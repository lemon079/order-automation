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
      return NextResponse.json(
        {
          status: "error",
          db: error.message,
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
    return NextResponse.json(
      {
        status: "error",
        db: err instanceof Error ? err.message : "unknown error",
        latency_ms: latencyMs,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
