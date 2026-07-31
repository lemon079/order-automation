import { describe, it, expect } from "vitest";

/**
 * Which routes the session middleware must not intercept.
 *
 * The bug this pins: /api/cron was absent from the allowlist, so an
 * unauthenticated GET was redirected to /signin with a 307 before the route's
 * own CRON_SECRET check could run. An external scheduler holding a valid token
 * was turned away, and the secret gated nothing.
 *
 * It went unnoticed because offer expiry does not depend on that endpoint — a
 * pg_cron job sweeps inside Postgres every minute. The HTTP route is the
 * fallback for any host without pg_cron, and it was quietly unreachable.
 *
 * The predicate is duplicated rather than imported: the middleware module pulls
 * in the Supabase SSR client at import time.
 */
const PUBLIC_API_PREFIXES = [
  "/api/driver",
  "/api/health",
  "/api/v1/webhook",
  "/api/cron",
];

const PUBLIC_PATHS = [
  "/", "/signin", "/signup", "/callback", "/signout",
  "/forgot-password", "/reset-password",
  "/manifest.webmanifest", "/manifest.json", "/robots.txt", "/sitemap.xml",
];

/**
 * True when the middleware lets the request through to the route.
 *
 * Segment-aware on purpose. A bare startsWith made "/api/drivers" match the
 * "/api/driver" entry, waving the session-authenticated admin route past the
 * middleware.
 */
function bypassesSessionCheck(pathname: string): boolean {
  return (
    PUBLIC_PATHS.some((p) => pathname === p) ||
    PUBLIC_API_PREFIXES.some(
      (p) => pathname === p || pathname.startsWith(`${p}/`),
    )
  );
}

describe("routes that authenticate themselves or are public static files", () => {
  // Each of these enforces its own gate or is a public manifest/asset, so a session redirect would break it.
  it.each([
    ["/api/cron/sweep-offers", "bearer CRON_SECRET"],
    ["/api/driver/orders", "driver JWT"],
    ["/api/driver/auth/login", "phone + PIN"],
    ["/api/v1/webhook/whatsapp", "Twilio signature"],
    ["/api/health", "deliberately open"],
    ["/manifest.webmanifest", "public manifest"],
    ["/manifest.json", "public manifest"],
  ])("%s reaches its route (%s)", (path) => {
    expect(bypassesSessionCheck(path)).toBe(true);
  });
});

describe("routes that require a browser session", () => {
  it.each([
    "/api/orders",
    "/api/orders/abc-123",
    "/api/drivers",
    "/org/o1/business/b1/dashboard",
    "/businesses",
  ])("%s is still gated by the session middleware", (path) => {
    expect(bypassesSessionCheck(path)).toBe(false);
  });
});

describe("prefix matching does not over-match", () => {
  it("does not open a route that merely shares a prefix string", () => {
    // "/api/drivers" (admin, session-authenticated) shares a string prefix with
    // "/api/driver" (the driver app's own JWT-authenticated API). A careless
    // startsWith conflates them.
    expect("/api/drivers".startsWith("/api/driver")).toBe(true);
    expect(bypassesSessionCheck("/api/drivers")).toBe(false);
  });

  it("still matches the allowlisted prefix itself and everything under it", () => {
    expect(bypassesSessionCheck("/api/driver")).toBe(true);
    expect(bypassesSessionCheck("/api/driver/orders")).toBe(true);
    expect(bypassesSessionCheck("/api/driver/auth/reset-pin/start")).toBe(true);
  });

  it("does not open sibling routes of the other allowlisted prefixes", () => {
    expect(bypassesSessionCheck("/api/healthcheck")).toBe(false);
    expect(bypassesSessionCheck("/api/crontab")).toBe(false);
  });
});
