import { vi, describe, it, expect, beforeEach } from "vitest";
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

describe("LangGraph Call Intake Pipeline End-to-End", () => {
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

  it("should save order to DB, assign driver with fewest orders, and generate confirmation message", async () => {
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

    // Asserts
    console.log("PIPELINE TEST RESULT 1:", JSON.stringify(result, null, 2));
    expect(result.currentStep).toBe("confirmed");
    expect(result.order_id).toBe("order-999");
    expect(result.assigned_driver_id).toBe("driver-888");
    expect(result.reply_text).toContain("Order Confirmed");
    expect(result.reply_text).toContain("Bilal (0300-1112223)");
  });

  it("should complete order saving and return pending status when no active drivers exist", async () => {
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

    // 3. Mock DB - saveToDbNode: find customer -> customer not found
    mockCustomers.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });
    // saveToDbNode: insert new customer
    mockCustomers.single.mockResolvedValueOnce({
      data: { id: "customer-456" },
      error: null,
    });
    // saveToDbNode: insert order
    mockOrders.single.mockResolvedValueOnce({
      data: { id: "order-999" },
      error: null,
    });

    // 4. Mock DB - assignDriverNode: query active driver -> return empty list (no drivers active)
    mockDrivers.limit.mockResolvedValueOnce({
      data: [],
      error: null,
    });

    const result = await executeCallIntake(
      "tx-123",
      "I want to order 2 Panadol from Main Boulevard DHA Phase 6 to House 12 Street 3 DHA Phase 5. My name is Ali and my phone is 0321-1234567.",
      "thread-complete",
      "0321-1234567",
      "biz-123"
    );

    // Asserts
    console.log("PIPELINE TEST RESULT 2:", JSON.stringify(result, null, 2));
    expect(result.currentStep).toBe("confirmed");
    expect(result.order_id).toBe("order-999");
    expect(result.assigned_driver_id).toBeNull();
    expect(result.reply_text).toContain("currently assigning a delivery driver");
  });
});
