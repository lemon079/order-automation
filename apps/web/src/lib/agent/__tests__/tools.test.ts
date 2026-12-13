import { describe, it, expect, vi, beforeEach } from "vitest";

const getServiceSupabaseMock = vi.fn();
const geocodeAddressMock = vi.fn();

vi.mock("../supabase-service", () => ({
  getServiceSupabase: () => getServiceSupabaseMock(),
}));

vi.mock("@repo/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/shared")>();
  return {
    ...actual,
    geocodeAddress: (...args: unknown[]) => geocodeAddressMock(...args),
  };
});

import {
  searchCatalogTool,
  createDraftOrderTool,
  escalateToSupportTool,
  searchBusinessKnowledgeTool,
  escapeIlike,
} from "../tools";
import { getGeminiModelId, getProviderName } from "../llm";

const BIZ_ID = "11111111-1111-4111-8111-111111111111";

function getSchemaKeys(toolObj: { schema: unknown }): string[] {
  const schema = toolObj.schema as { shape?: Record<string, unknown> };
  return Object.keys(schema.shape ?? {});
}

describe("agent tool schema boundaries & helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    geocodeAddressMock.mockResolvedValue(null);
  });

  it("exposes no business_id parameter on any tool schema", () => {
    for (const t of [
      searchCatalogTool,
      createDraftOrderTool,
      escalateToSupportTool,
      searchBusinessKnowledgeTool,
    ]) {
      expect(getSchemaKeys(t), `${t.name} must not accept business_id`).not.toContain(
        "business_id",
      );
    }
  });

  it("fails closed when configurable.business_id is missing or invalid", async () => {
    const res = await searchCatalogTool.invoke({ query: "panadol" }, {
      configurable: { business_id: "not-a-uuid" },
    });
    expect(String(res)).toMatch(/error/i);
  });

  it("escapes %, _, and backslash in ILIKE patterns", () => {
    expect(escapeIlike("100%_off\\deal")).toBe("100\\%\\_off\\\\deal");
  });

  it("defaults Gemini model id to gemini-2.5-flash and resolves provider dynamically", () => {
    const prevModel = process.env.GEMINI_MODEL;
    const prevProvider = process.env.AGENT_MODEL_PROVIDER;
    delete process.env.GEMINI_MODEL;
    process.env.AGENT_MODEL_PROVIDER = "OLLAMA";

    expect(getGeminiModelId()).toBe("gemini-2.5-flash");
    expect(getProviderName()).toBe("ollama");

    if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
    if (prevProvider !== undefined) {
      process.env.AGENT_MODEL_PROVIDER = prevProvider;
    } else {
      delete process.env.AGENT_MODEL_PROVIDER;
    }
  });
});

describe("createDraftOrderTool behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    geocodeAddressMock.mockResolvedValue(null);
  });

  it("rejects invalid phone numbers before touching Supabase", async () => {
    const res = await createDraftOrderTool.invoke(
      {
        customer_name: "Ali",
        customer_phone: "not-a-phone",
        delivery_address: "House 1, Lahore",
        items: [{ name: "Panadol Extra", quantity: 1 }],
      },
      { configurable: { business_id: BIZ_ID } },
    );
    expect(String(res)).toMatch(/valid contact phone number/i);
    expect(getServiceSupabaseMock).not.toHaveBeenCalled();
  });

  it("merges duplicate resolved products, skips fallback geocode when delivery_source is set, supports dry_run, and returns jazzcash_number", async () => {
    const rpcMock = vi.fn();
    const insertMock = vi.fn();
    const upsertMock = vi.fn();

    getServiceSupabaseMock.mockReturnValue({
      from: (table: string) => {
        if (table === "businesses") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    jazzcash_number: "03009876543",
                    address: "Shop 1, Lahore",
                    address_lat: 31.5,
                    address_lng: 74.3,
                    address_place_id: "BIZ_PLACE",
                    address_precision: "ROOFTOP",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "products") {
          return {
            select: () => ({
              eq: () => ({
                ilike: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: "prod-1",
                        name: "Panadol Extra",
                        price: 250,
                        prescription_required: false,
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return { insert: insertMock, upsert: upsertMock };
      },
      rpc: rpcMock,
    });

    const res = await createDraftOrderTool.invoke(
      {
        customer_name: "Ayesha",
        customer_phone: "03001234567",
        delivery_address: "House 12, Gulberg, Lahore",
        payment_method: "jazzcash",
        delivery_source: "text_only",
        items: [
          { name: "Panadol Extra", quantity: 2 },
          { name: "Panadol Extra", quantity: 3 },
        ],
      },
      { configurable: { business_id: BIZ_ID, dry_run: true } },
    );

    // 5 units * Rs. 250 = Rs. 1250
    expect(String(res)).toContain("[DRY RUN]");
    expect(String(res)).toContain("Rs. 1250");
    expect(String(res)).toContain("03009876543");
    // delivery_source was explicitly provided -> must not run fallback geocodeAddress
    expect(geocodeAddressMock).not.toHaveBeenCalled();
    // dry_run -> zero mutations
    expect(rpcMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("sanitizes pharmacy expired-unit counts from reserve_stock errors", async () => {
    getServiceSupabaseMock.mockReturnValue({
      from: (table: string) => {
        if (table === "businesses") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    jazzcash_number: null,
                    address: "Shop 1",
                    address_lat: null,
                    address_lng: null,
                    address_place_id: null,
                    address_precision: null,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "products") {
          return {
            select: () => ({
              eq: () => ({
                ilike: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: "prod-1",
                        name: "Panadol Extra",
                        price: 250,
                        prescription_required: false,
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "customers") {
          return {
            upsert: () => ({
              select: () => ({
                single: async () => ({ data: { id: "cust-1" }, error: null }),
              }),
            }),
          };
        }
        return {};
      },
      rpc: async () => ({
        data: null,
        error: {
          message:
            'Insufficient in-date stock for "Panadol Extra": short by 2, with 14 expired unit(s) on hand',
        },
      }),
    });

    const res = await createDraftOrderTool.invoke(
      {
        customer_name: "Ayesha",
        customer_phone: "03001234567",
        delivery_address: "House 12, Gulberg, Lahore",
        delivery_source: "text_only",
        items: [{ name: "Panadol Extra", quantity: 3 }],
      },
      { configurable: { business_id: BIZ_ID } },
    );

    expect(String(res)).toContain('Insufficient stock for "Panadol Extra" (short by 2).');
    expect(String(res)).not.toMatch(/expired/i);
    expect(String(res)).not.toContain("14");
  });
});

describe("escalateToSupportTool behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("supports dry_run without touching Supabase", async () => {
    const res = await escalateToSupportTool.invoke(
      {
        reason: "Customer asked for a human",
        callback_number: "03001234567",
      },
      { configurable: { business_id: BIZ_ID, dry_run: true } },
    );
    expect(String(res)).toContain("[DRY RUN]");
    expect(String(res)).toContain("+923001234567");
    expect(getServiceSupabaseMock).not.toHaveBeenCalled();
  });

  it("deduplicates open support requests within 15 minutes and only queries pending orders", async () => {
    const supportInsertMock = vi.fn();
    const orderEqCalls: Array<[string, unknown]> = [];

    getServiceSupabaseMock.mockReturnValue({
      from: (table: string) => {
        if (table === "support_requests") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  gte: () => ({
                    eq: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: { id: "sr-existing" }, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
            insert: supportInsertMock,
          };
        }
        if (table === "orders") {
          const chain = {
            eq: (col: string, val: unknown) => {
              orderEqCalls.push([col, val]);
              return chain;
            },
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          };
          return { select: () => chain };
        }
        return {};
      },
    });

    const res = await escalateToSupportTool.invoke(
      {
        reason: "Customer stuck",
        callback_number: "03001234567",
      },
      {
        configurable: {
          business_id: BIZ_ID,
          customer_phone: "+923001234567",
        },
      },
    );

    expect(String(res)).toMatch(/already been notified/i);
    expect(supportInsertMock).not.toHaveBeenCalled();
    expect(orderEqCalls).toContainEqual(["status", "pending"]);
  });
});
