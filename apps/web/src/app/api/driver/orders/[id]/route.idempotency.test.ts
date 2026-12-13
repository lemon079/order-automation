import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { NextRequest } from "next/server";
import { PATCH } from "./route";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { verifyActiveDriverRequest } from "@/lib/auth/driver-auth";

vi.mock("@repo/shared/supabase/server", () => ({
  createServiceRoleClient: vi.fn(),
}));

vi.mock("@/lib/auth/driver-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/driver-auth")>();
  return {
    ...actual,
    verifyActiveDriverRequest: vi.fn(),
  };
});

const { mockCreateMessage } = vi.hoisted(() => ({
  mockCreateMessage: vi.fn(),
}));

vi.mock("twilio", () => ({
  default: vi.fn(() => ({
    messages: {
      create: mockCreateMessage,
    },
  })),
}));

describe("PATCH /api/driver/orders/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (verifyActiveDriverRequest as Mock).mockResolvedValue({
      driverId: "d1",
      businessId: "b1",
      name: "Test Driver",
      isActive: true,
      tokenVersion: 1,
    });
    process.env.TWILIO_ACCOUNT_SID = "test_sid";
    process.env.TWILIO_AUTH_TOKEN = "test_token";
    process.env.TWILIO_WHATSAPP_NUMBER = "whatsapp:+14155238886";
  });

  function createMockRequest(body: Record<string, unknown>) {
    return new NextRequest("http://localhost/api/driver/orders/123", {
      method: "PATCH",
      headers: { Authorization: "Bearer token" },
      body: JSON.stringify(body),
    });
  }

  function setupSupabaseMock(
    orderStatus: string,
    paymentStatus: "paid" | "unpaid" = "unpaid",
  ) {
    const updateCalls: Record<string, unknown>[] = [];
    const mockIs = vi.fn().mockResolvedValue({ error: null });

    const supabaseMock = {
      from: vi.fn((table: string) => {
        if (table === "orders") {
          const chain = {
            select: vi.fn().mockReturnThis(),
            update: vi.fn((payload: Record<string, unknown>) => {
              updateCalls.push(payload);
              return chain;
            }),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: "123",
                order_number: 101,
                status: orderStatus,
                payment_status: paymentStatus,
                business_id: "b1",
                customer_phone: "+923001234567",
                customer_name: "Test",
              },
              error: null,
            }),
            maybeSingle: vi.fn().mockImplementation(() =>
              Promise.resolve({
                data: {
                  id: "123",
                  order_number: 101,
                  status: "delivered",
                  payment_status:
                    (updateCalls.at(-1)?.payment_status as string | undefined) ??
                    paymentStatus,
                  business_id: "b1",
                  customer_phone: "+923001234567",
                  customer_name: "Test",
                },
                error: null,
              }),
            ),
          };
          return chain;
        }
        if (table === "assignments") {
          return {
            update: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: mockIs,
          };
        }
        if (table === "businesses") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: { twilio_number: "+14155238886", name: "Test Biz" },
              error: null,
            }),
          };
        }
        return {};
      }),
    };

    (createServiceRoleClient as Mock).mockReturnValue(supabaseMock);
    return { supabaseMock, updateCalls };
  }

  it("short-circuits and does not call Twilio if order is already delivered", async () => {
    const { supabaseMock, updateCalls } = setupSupabaseMock("delivered");
    const req = createMockRequest({ status: "delivered" });

    const response = await PATCH(req, { params: Promise.resolve({ id: "123" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.status).toBe("delivered");
    expect(mockCreateMessage).not.toHaveBeenCalled();
    expect(updateCalls).toHaveLength(0);
    expect(supabaseMock.from).toHaveBeenCalledTimes(1);
  });

  it("proceeds with update and calls Twilio when transitioning from in_transit to delivered", async () => {
    const { updateCalls } = setupSupabaseMock("in_transit", "unpaid");
    const req = createMockRequest({ status: "delivered", payment_collected: true });

    const response = await PATCH(req, { params: Promise.resolve({ id: "123" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.status).toBe("delivered");
    expect(updateCalls).toEqual([{ status: "delivered", payment_status: "paid" }]);
    expect(mockCreateMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "whatsapp:+14155238886",
        to: "whatsapp:+923001234567",
      }),
    );
  });

  it("never downgrades an already-paid order back to unpaid when payment_collected is false", async () => {
    const { updateCalls } = setupSupabaseMock("in_transit", "paid");
    const req = createMockRequest({ status: "delivered", payment_collected: false });

    const response = await PATCH(req, { params: Promise.resolve({ id: "123" }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.payment_status).toBe("paid");
    expect(updateCalls).toEqual([{ status: "delivered" }]);
  });
});
