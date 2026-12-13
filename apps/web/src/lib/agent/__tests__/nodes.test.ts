import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type BaseMessage,
} from "@langchain/core/messages";

const geocodeAddressMock = vi.fn();
const isGeocodingConfiguredMock = vi.fn();

vi.mock("@repo/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/shared")>();
  return {
    ...actual,
    geocodeAddress: (...args: unknown[]) => geocodeAddressMock(...args),
    isGeocodingConfigured: () => isGeocodingConfiguredMock(),
  };
});

import type { AgentState } from "../state";
import * as nodesModule from "../nodes";

type StateShape = typeof AgentState.State;

function makeState(overrides: Partial<StateShape> = {}): StateShape {
  return {
    messages: [],
    customer_phone: "+923001234567",
    business_id: "11111111-1111-4111-8111-111111111111",
    delivery_address: null,
    delivery_lat: null,
    delivery_lng: null,
    delivery_place_id: null,
    delivery_source: null,
    delivery_precision: null,
    pin_requested: false,
    stage: "gathering_items",
    ...overrides,
  } as StateShape;
}

describe("validateExtraction & postValidationRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    geocodeAddressMock.mockResolvedValue(null);
    isGeocodingConfiguredMock.mockReturnValue(false);
  });

  it("returns paired ToolMessage errors (never SystemMessage) for missing fields across all tool calls", async () => {
    const aiMsg = new AIMessage({
      id: "ai-missing",
      content: "",
      tool_calls: [
        {
          id: "tc-draft",
          name: "create_draft_order",
          args: {
            customer_name: "   ",
            customer_phone: "test-sender",
            delivery_address: "",
            items: [],
          },
        },
        {
          id: "tc-search",
          name: "search_catalog",
          args: { query: "panadol" },
        },
      ],
    });

    const result = await nodesModule.validateExtraction(
      makeState({ messages: [new HumanMessage("order please"), aiMsg], customer_phone: "test-sender" }),
    );

    expect(result.messages).toBeDefined();
    expect(result.messages).toHaveLength(2);
    for (const msg of result.messages ?? []) {
      expect(SystemMessage.isInstance(msg)).toBe(false);
      expect(ToolMessage.isInstance(msg)).toBe(true);
    }

    const [first, second] = result.messages as ToolMessage[];
    expect(first.tool_call_id).toBe("tc-draft");
    expect(first.name).toBe("create_draft_order");
    expect(first.status).toBe("error");
    expect(second.tool_call_id).toBe("tc-search");
    expect(second.name).toBe("search_catalog");
    expect(second.status).toBe("error");

    expect(
      nodesModule.postValidationRoute(makeState({ messages: [aiMsg, ...result.messages!] })),
    ).toBe("agent");
  });

  it("rejects non-integer quantities and invalid phone numbers via Zod validation", async () => {
    const aiMsg = new AIMessage({
      id: "ai-bad-args",
      content: "",
      tool_calls: [
        {
          id: "tc-1",
          name: "create_draft_order",
          args: {
            customer_name: "Ali",
            customer_phone: "not-a-phone",
            delivery_address: "House 5, Gulberg, Lahore",
            items: [{ name: "Panadol", quantity: 1.5 }],
          },
        },
      ],
    });

    const result = await nodesModule.validateExtraction(
      makeState({ messages: [aiMsg], customer_phone: "test-sender" }),
    );

    expect(result.messages).toHaveLength(1);
    expect(ToolMessage.isInstance(result.messages![0])).toBe(true);
    expect((result.messages![0] as ToolMessage).status).toBe("error");
  });

  it("intercepts multiple create_draft_order calls in the same turn with paired ToolMessages", async () => {
    const aiMsg = new AIMessage({
      id: "ai-multi",
      content: "",
      tool_calls: [
        {
          id: "tc-a",
          name: "create_draft_order",
          args: {
            customer_name: "Ali",
            customer_phone: "03001234567",
            delivery_address: "House 1, Lahore",
            items: [{ name: "Panadol", quantity: 1 }],
          },
        },
        {
          id: "tc-b",
          name: "create_draft_order",
          args: {
            customer_name: "Ali",
            customer_phone: "03001234567",
            delivery_address: "House 1, Lahore",
            items: [{ name: "Syrup", quantity: 1 }],
          },
        },
      ],
    });

    const result = await nodesModule.validateExtraction(makeState({ messages: [aiMsg] }));
    expect(result.messages).toHaveLength(2);
    expect(result.messages!.every((m) => ToolMessage.isInstance(m))).toBe(true);
    expect((result.messages![0] as ToolMessage).tool_call_id).toBe("tc-a");
    expect((result.messages![1] as ToolMessage).tool_call_id).toBe("tc-b");
  });

  it("returns a ToolMessage error (never SystemMessage) when asking for a WhatsApp location pin", async () => {
    isGeocodingConfiguredMock.mockReturnValue(true);
    geocodeAddressMock.mockResolvedValue({
      lat: 31.52,
      lng: 74.35,
      placeId: "P_APPROX",
      precision: "APPROXIMATE",
      formattedAddress: "Lahore",
    });

    const aiMsg = new AIMessage({
      id: "ai-approx",
      content: "",
      tool_calls: [
        {
          id: "tc-approx",
          name: "create_draft_order",
          args: {
            customer_name: "Ayesha",
            customer_phone: "03001234567",
            delivery_address: "somewhere near main market",
            items: [{ name: "Panadol Extra", quantity: 2 }],
          },
        },
      ],
    });

    const result = await nodesModule.validateExtraction(
      makeState({ messages: [aiMsg], pin_requested: false }),
    );

    expect(result.pin_requested).toBe(true);
    expect(result.stage).toBe("gathering_address");
    expect(result.messages).toHaveLength(1);
    expect(ToolMessage.isInstance(result.messages![0])).toBe(true);
    expect((result.messages![0] as ToolMessage).tool_call_id).toBe("tc-approx");
    expect((result.messages![0] as ToolMessage).status).toBe("error");
    expect(
      nodesModule.postValidationRoute(makeState({ messages: [aiMsg, result.messages![0]] })),
    ).toBe("agent");
  });

  it("routes valid tool calls to tools", () => {
    const aiMsg = new AIMessage({
      id: "ai-ok",
      content: "",
      tool_calls: [{ id: "tc-ok", name: "create_draft_order", args: {} }],
    });
    expect(nodesModule.postValidationRoute(makeState({ messages: [aiMsg] }))).toBe("tools");
  });
});

describe("postToolsCleanup", () => {
  it("resets delivery location state and stage after create_draft_order succeeds", () => {
    const postToolsCleanup = (nodesModule as Record<string, unknown>).postToolsCleanup as
      | ((s: StateShape) => Partial<StateShape>)
      | undefined;
    expect(postToolsCleanup).toBeTypeOf("function");

    const result = postToolsCleanup!(
      makeState({
        delivery_lat: 31.5,
        delivery_lng: 74.3,
        delivery_place_id: "PLACE_1",
        delivery_source: "whatsapp_pin",
        delivery_precision: "ROOFTOP",
        delivery_address: "Liberty Market, Lahore",
        pin_requested: true,
        stage: "confirming",
        messages: [
          new ToolMessage({
            tool_call_id: "tc-1",
            name: "create_draft_order",
            content: "Order #42 created successfully! Total: Rs. 500.",
          }),
        ],
      }),
    );

    expect(result).toEqual({
      delivery_lat: null,
      delivery_lng: null,
      delivery_place_id: null,
      delivery_source: null,
      delivery_precision: null,
      delivery_address: null,
      pin_requested: false,
      stage: "greeting",
    });
  });

  it("does not reset location state when create_draft_order fails or another tool runs", () => {
    const postToolsCleanup = (nodesModule as Record<string, unknown>).postToolsCleanup as
      | ((s: StateShape) => Partial<StateShape>)
      | undefined;
    expect(postToolsCleanup).toBeTypeOf("function");

    const failedOrder = postToolsCleanup!(
      makeState({
        delivery_address: "Liberty Market",
        messages: [
          new ToolMessage({
            tool_call_id: "tc-1",
            name: "create_draft_order",
            content: "Error: could not find items in catalog.",
          }),
        ],
      }),
    );
    expect(failedOrder).toEqual({});

    const catalogOnly = postToolsCleanup!(
      makeState({
        delivery_address: "Liberty Market",
        messages: [
          new ToolMessage({
            tool_call_id: "tc-2",
            name: "search_catalog",
            content: "Found items:\n• Panadol — Rs. 250",
          }),
        ],
      }),
    );
    expect(catalogOnly).toEqual({});
  });
});

describe("formatResponse", () => {
  it("returns only the single formatted AIMessage, flattens multipart content, and preserves metadata", () => {
    const prev = new HumanMessage({ id: "h-1", content: "hi" });
    const multipartAi = new AIMessage({
      id: "ai-mp",
      content: [
        { type: "text", text: "### **Order**\n" },
        { type: "text", text: "Total: **Rs. 500** and `ORD-1`" },
      ],
      additional_kwargs: { thought_signature: "sig-1" },
      response_metadata: { finish_reason: "STOP" },
      usage_metadata: { input_tokens: 12, output_tokens: 8, total_tokens: 20 },
    });

    const result = nodesModule.formatResponse(makeState({ messages: [prev, multipartAi] }));

    expect(result.messages).toHaveLength(1);
    const formatted = result.messages![0] as AIMessage;
    expect(formatted.id).toBe("ai-mp");
    expect(formatted.content).toBe("*Order*\nTotal: *Rs. 500* and `ORD-1`");
    expect(formatted.additional_kwargs).toEqual({ thought_signature: "sig-1" });
    expect(formatted.response_metadata).toEqual({ finish_reason: "STOP" });
    expect(formatted.usage_metadata).toEqual({
      input_tokens: 12,
      output_tokens: 8,
      total_tokens: 20,
    });
  });
});

describe("windowMessages", () => {
  it("caps history to <= 24 messages starting on a HumanMessage boundary without splitting tool pairs", () => {
    const windowMessages = (nodesModule as Record<string, unknown>).windowMessages as
      | ((msgs: BaseMessage[], max?: number) => BaseMessage[])
      | undefined;
    expect(windowMessages).toBeTypeOf("function");

    const history: BaseMessage[] = [];
    for (let i = 0; i < 10; i++) {
      history.push(new HumanMessage(`turn ${i}`));
      history.push(
        new AIMessage({
          content: "",
          tool_calls: [{ id: `tc-${i}`, name: "search_catalog", args: { query: "x" } }],
        }),
      );
      history.push(
        new ToolMessage({ tool_call_id: `tc-${i}`, name: "search_catalog", content: "ok" }),
      );
      history.push(new AIMessage(`reply ${i}`));
    }

    const windowed = windowMessages!(history, 24);
    expect(windowed.length).toBeLessThanOrEqual(24);
    expect(windowed.length).toBeGreaterThan(0);
    expect(HumanMessage.isInstance(windowed[0])).toBe(true);
    // Every ToolMessage in the window must be preceded by an AIMessage with a matching tool_call id
    for (let i = 0; i < windowed.length; i++) {
      const m = windowed[i];
      if (ToolMessage.isInstance(m)) {
        const prev = windowed[i - 1];
        expect(AIMessage.isInstance(prev)).toBe(true);
      }
    }
  });
});
