import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockCreateClient, mockCreateServiceRoleClient, mockStartPhoneVerification, mockFindActiveDriverByPhone } =
  vi.hoisted(() => ({
    mockCreateClient: vi.fn(),
    mockCreateServiceRoleClient: vi.fn(),
    mockStartPhoneVerification: vi.fn(),
    mockFindActiveDriverByPhone: vi.fn(),
  }));

vi.mock("@repo/shared/supabase/server", () => ({
  createClient: mockCreateClient,
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

vi.mock("@/lib/twilio-verify", () => ({
  startPhoneVerification: mockStartPhoneVerification,
}));

vi.mock("@/lib/auth/driver-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/driver-auth")>();
  return {
    ...actual,
    findActiveDriverByPhone: mockFindActiveDriverByPhone,
  };
});

import { POST as resetPinStartPOST } from "@/app/api/driver/auth/reset-pin/start/route";
import { GET as callbackGET } from "@/app/(auth)/callback/route";
import { POST as signoutPOST } from "@/app/(auth)/signout/route";
import { GET as sweepOffersGET } from "@/app/api/cron/sweep-offers/route";

describe("POST /api/driver/auth/reset-pin/start", () => {
  let phoneCounter = 1000000;
  const nextPhone = () => `+9230${String(phoneCounter++).padStart(8, "0")}`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns HTTP 200 genericOk when startPhoneVerification succeeds with { ok: true }", async () => {
    const phone = nextPhone();
    mockFindActiveDriverByPhone.mockResolvedValue({
      id: "drv-1",
      business_id: "biz-1",
      name: "Ali",
      phone_number: phone,
      whatsapp_number: phone,
      pin_hash: "hash",
    });
    mockStartPhoneVerification.mockResolvedValue({ ok: true });

    const req = new NextRequest("http://localhost:3000/api/driver/auth/reset-pin/start", {
      method: "POST",
      body: JSON.stringify({ phone_number: phone }),
    });

    const res = await resetPinStartPOST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toContain("If that number belongs to a driver");
  });

  it("returns the exact same HTTP 200 genericOk when startPhoneVerification fails (no phone-enumeration oracle)", async () => {
    const phone = nextPhone();
    mockFindActiveDriverByPhone.mockResolvedValue({
      id: "drv-2",
      business_id: "biz-1",
      name: "Bilal",
      phone_number: phone,
      whatsapp_number: phone,
      pin_hash: "hash",
    });
    mockStartPhoneVerification.mockResolvedValue({
      ok: false,
      error: "Twilio temporarily unavailable",
    });

    const req = new NextRequest("http://localhost:3000/api/driver/auth/reset-pin/start", {
      method: "POST",
      body: JSON.stringify({ phone_number: phone }),
    });

    const res = await resetPinStartPOST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toContain("If that number belongs to a driver");
  });

  it("returns the exact same HTTP 200 genericOk when no driver exists", async () => {
    const phone = nextPhone();
    mockFindActiveDriverByPhone.mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/driver/auth/reset-pin/start", {
      method: "POST",
      body: JSON.stringify({ phone_number: phone }),
    });

    const res = await resetPinStartPOST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toContain("If that number belongs to a driver");
    expect(mockStartPhoneVerification).not.toHaveBeenCalled();
  });
});

describe("GET /(auth)/callback", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_APP_URL;

    mockCreateClient.mockResolvedValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } } }),
      },
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [] }),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [] }),
      })),
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it.each([
    "//evil.com/phish",
    "/\\evil.com/phish",
    "https://evil.com/phish",
    "javascript:alert(1)",
    "/reset-password\r\nSet-Cookie: pwn=1",
  ])("blocks open-redirect payload %s", async (maliciousNext) => {
    const url = new URL("https://app.example.com/callback");
    url.searchParams.set("code", "valid-code");
    url.searchParams.set("next", maliciousNext);

    const res = await callbackGET(new Request(url.toString()));
    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    expect(location).toBe("https://app.example.com/onboarding");
  });

  it("allows safe relative next paths", async () => {
    const req = new Request("https://app.example.com/callback?code=valid-code&next=/reset-password");
    const res = await callbackGET(req);
    expect(res.headers.get("location")).toBe("https://app.example.com/reset-password");
  });

  it("ignores spoofed x-forwarded-host header in production", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const req = new Request("https://app.example.com/callback?code=valid-code&next=/businesses", {
      headers: { "x-forwarded-host": "evil.attacker.com" },
    });
    const res = await callbackGET(req);
    expect(res.headers.get("location")).toBe("https://app.example.com/businesses");
  });

  it("uses configured NEXT_PUBLIC_APP_URL origin when valid", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.NEXT_PUBLIC_APP_URL = "https://portal.orderauto.pk";
    const req = new Request("http://internal:3000/callback?code=valid-code&next=/reset-password", {
      headers: { "x-forwarded-host": "evil.attacker.com" },
    });
    const res = await callbackGET(req);
    expect(res.headers.get("location")).toBe("https://portal.orderauto.pk/reset-password");
  });
});

describe("POST /(auth)/signout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 303 See Other redirect to /signin on success", async () => {
    mockCreateClient.mockResolvedValue({
      auth: { signOut: vi.fn().mockResolvedValue({ error: null }) },
    });

    const res = await signoutPOST(new Request("https://app.example.com/signout", { method: "POST" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://app.example.com/signin");
  });

  it("sanitizes raw Supabase error messages on signout failure", async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        signOut: vi.fn().mockResolvedValue({
          error: { message: "internal postgres relation auth.sessions does not exist" },
        }),
      },
    });

    const res = await signoutPOST(new Request("https://app.example.com/signout", { method: "POST" }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).not.toContain("postgres");
    expect(body.error).toBe("Something went wrong. Please try again.");
  });
});

describe("GET /api/cron/sweep-offers", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("fails closed with 500 when CRON_SECRET is not configured", async () => {
    const req = new NextRequest("http://localhost:3000/api/cron/sweep-offers");
    const res = await sweepOffersGET(req);
    expect(res.status).toBe(500);
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it("rejects missing or wrong Bearer token with 401", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-1234";
    const req = new NextRequest("http://localhost:3000/api/cron/sweep-offers", {
      headers: { Authorization: "Bearer wrong-token" },
    });
    const res = await sweepOffersGET(req);
    expect(res.status).toBe(401);
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it("accepts matching Bearer token and sweeps bounded expired offers", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-1234";
    const mockLimit = vi.fn().mockResolvedValue({
      data: [
        { id: "off-1", order_id: "ord-1", driver_id: "drv-1" },
        { id: "off-2", order_id: "ord-2", driver_id: "drv-2" },
      ],
      error: null,
    });
    const mockRpc = vi.fn().mockResolvedValue({ data: true, error: null });
    (mockCreateServiceRoleClient as Mock).mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        limit: mockLimit,
      })),
      rpc: mockRpc,
    });

    const req = new NextRequest("http://localhost:3000/api/cron/sweep-offers", {
      headers: { Authorization: "Bearer super-secret-cron-token-1234" },
    });
    const res = await sweepOffersGET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.swept).toBe(2);
    expect(mockLimit).toHaveBeenCalledWith(100);
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });
});
