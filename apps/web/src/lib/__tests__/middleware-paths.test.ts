import { describe, it, expect } from "vitest";
import {
  bypassesSessionCheck,
  isPublicApiPath,
  isPublicPagePath,
} from "@repo/shared/supabase/middleware-paths";

describe("routes that authenticate themselves or are public static files", () => {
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

  it("classifies public page paths separately from public API paths", () => {
    expect(isPublicPagePath("/signin")).toBe(true);
    expect(isPublicApiPath("/signin")).toBe(false);

    expect(isPublicApiPath("/api/cron/sweep-offers")).toBe(true);
    expect(isPublicPagePath("/api/cron/sweep-offers")).toBe(false);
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
    expect("/api/drivers".startsWith("/api/driver")).toBe(true);
    expect(isPublicApiPath("/api/drivers")).toBe(false);
    expect(bypassesSessionCheck("/api/drivers")).toBe(false);
  });

  it("still matches the allowlisted prefix itself and everything under it", () => {
    expect(isPublicApiPath("/api/driver")).toBe(true);
    expect(isPublicApiPath("/api/driver/orders")).toBe(true);
    expect(isPublicApiPath("/api/driver/auth/reset-pin/start")).toBe(true);
  });

  it("does not open sibling routes of the other allowlisted prefixes", () => {
    expect(bypassesSessionCheck("/api/healthcheck")).toBe(false);
    expect(bypassesSessionCheck("/api/crontab")).toBe(false);
  });
});
