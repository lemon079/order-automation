import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeCallIntake } from "../graph";
import { createModel } from "../model";

// Mock the model creator
vi.mock("../model", () => ({
  createModel: vi.fn(),
}));

// Mock supabase client
const createTableMock = () => {
  return {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    is: vi.fn(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
    then: vi.fn(),
  };
};

const mockCustomers = createTableMock();
const mockOrders = createTableMock();
const mockOrderItems = createTableMock();
const mockDrivers = createTableMock();
const mockAssignments = createTableMock();

const mockSupabase = {
  from: (table: string) => {
    if (table === "customers") return mockCustomers;
    if (table === "orders") return mockOrders;
    if (table === "order_items") return mockOrderItems;
    if (table === "drivers") return mockDrivers;
    if (table === "assignments") return mockAssignments;
    throw new Error(`Unexpected table mock: ${table}`);
  },
};

vi.mock("../supabase", () => ({
  getSupabaseAdmin: () => mockSupabase,
}));

function setupTableMock(mock: any) {
  mock.select.mockReturnValue(mock);
  mock.insert.mockReturnValue(mock);
  mock.update.mockReturnValue(mock);
  mock.eq.mockReturnValue(mock);
  mock.order.mockReturnValue(mock);
  mock.limit.mockReturnValue(mock);
  mock.is.mockReturnValue(mock);
  mock.then.mockImplementation((resolve: any) => resolve({ data: null, error: null }));
}

describe("LangGraph Call Intake Workflow", () => {
  const mockModel = {
    invoke: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    (createModel as any).mockReturnValue(mockModel);

    setupTableMock(mockCustomers);
    setupTableMock(mockOrders);
    setupTableMock(mockOrderItems);
    setupTableMock(mockDrivers);
    setupTableMock(mockAssignments);
  });

  it("should process a complete order message and transition to END (save state)", async () => {
    // 1. Mock Extraction (returns complete order)
    mockModel.invoke.mockResolvedValueOnce({
      content: JSON.stringify({
        customerName: "Ali",
        customerPhone: "0321-1234567",
        pickupAddress: "Main Boulevard, DHA Phase 6, Lahore",
        dropoffAddress: "House 12, Street 3, DHA Phase 5, Lahore",
        items: [{ name: "Panadol", quantity: 2 }],
        specialInstructions: null,
        confidenceScore: 0.95,
      }),
    });

    // 2. Mock Validation (returns valid: true)
    mockModel.invoke.mockResolvedValueOnce({
      content: JSON.stringify({
        issues: [],
        priority: "normal",
        priorityReason: "Standard delivery",
        summary: "Order is complete and valid",
      }),
    });

    // 3. Mock DB - saveToDbNode: find customer -> existing customer found
    mockCustomers.maybeSingle.mockResolvedValueOnce({
      data: { id: "customer-123", order_count: 5 },
      error: null,
    });
    
    // saveToDbNode: insert order -> return order id
    mockOrders.single.mockResolvedValueOnce({
      data: { id: "order-999" },
      error: null,
    });

    // 4. Mock DB - assignDriverNode: query active driver -> return Bilal
    mockDrivers.limit.mockResolvedValueOnce({
      data: [{ id: "driver-888", name: "Bilal", active_order_count: 2 }],
      error: null,
    });

    // 5. Mock DB - sendConfirmationNode: fetch driver info
    mockDrivers.single.mockResolvedValueOnce({
      data: { name: "Bilal", phone_number: "0300-1112223" },
      error: null,
    });

    const result = await executeCallIntake(
      "tx-123",
      "I want to order 2 Panadol from Main Boulevard DHA Phase 6 to House 12 Street 3 DHA Phase 5. My name is Ali and my phone is 0321-1234567.",
      "thread-complete",
      "0321-1234567",
      "biz-123"
    );

    console.log("GRAPH TEST RESULT:", JSON.stringify(result, null, 2));
    expect(result.currentStep).toBe("confirmed");
    expect(result.extraction?.customerName).toBe("Ali");
    expect(result.validation?.isValid).toBe(true);
    expect(result.reply_text).toContain("Order Confirmed");
  });

  it("should detect missing fields and route to askClarification", async () => {
    // 1. Mock Extraction (missing address and items)
    mockModel.invoke.mockResolvedValueOnce({
      content: JSON.stringify({
        customerName: "Ali",
        customerPhone: "0321-1234567",
        pickupAddress: null,
        dropoffAddress: null,
        items: [],
        specialInstructions: null,
        confidenceScore: 0.3,
      }),
    });

    // 2. Mock Validation (returns invalid due to missing items and addresses)
    mockModel.invoke.mockResolvedValueOnce({
      content: JSON.stringify({
        issues: [
          {
            type: "missing_pickup_address",
            field: "pickupAddress",
            message: "Pickup address is missing",
            suggestedQuestion: "Where should we pick up the order from?",
            severity: "error",
          },
          {
            type: "missing_items",
            field: "items",
            message: "No items specified",
            suggestedQuestion: "What items would you like to order?",
            severity: "error",
          },
        ],
        priority: "normal",
        priorityReason: "Incomplete details",
        summary: "Missing required details",
      }),
    });

    const result = await executeCallIntake(
      "tx-456",
      "Hi, my name is Ali and my number is 0321-1234567.",
      "thread-incomplete",
      "0321-1234567",
      "biz-123"
    );

    expect(result.currentStep).toBe("awaiting_response");
    expect(result.validation?.isValid).toBe(false);
    expect(result.reply_text).toContain("Where should we pick up the order from?");
    expect(result.reply_text).toContain("What items would you like to order?");
  });

  it("should reset thread state and send warning if message limit is reached", async () => {
    const threadId = "thread-limit-test";
    
    // Simulate 20 messages in thread history
    for (let i = 0; i < 10; i++) {
      mockModel.invoke.mockResolvedValueOnce({
        content: JSON.stringify({
          customerName: "Ali",
          customerPhone: "0321-1234567",
          pickupAddress: null,
          dropoffAddress: null,
          items: [],
          specialInstructions: null,
          confidenceScore: 0.3,
        }),
      });
      mockModel.invoke.mockResolvedValueOnce({
        content: JSON.stringify({
          issues: [{ type: "missing_items", field: "items", message: "Missing items", suggestedQuestion: "What items?", severity: "error" }],
          priority: "normal",
          priorityReason: "No items",
          summary: "Missing items",
        }),
      });
    }

    // Invoke 10 times (each adds 1 HumanMessage + 1 AIMessage in askClarificationNode)
    for (let i = 0; i < 10; i++) {
      await executeCallIntake(
        `tx-loop-${i}`,
        "Hello",
        threadId,
        "0321-1234567",
        "biz-123"
      );
    }

    // The 11th invoke should hit the limit (10 human + 10 AI = 20 messages)
    const limitResult = await executeCallIntake(
      "tx-limit-hit",
      "Hello",
      threadId,
      "0321-1234567",
      "biz-123"
    );

    expect(limitResult.reply_text).toContain("exceeded the conversation limit");
    expect(limitResult.messages.length).toBe(0); // Resets messages
  });
});
