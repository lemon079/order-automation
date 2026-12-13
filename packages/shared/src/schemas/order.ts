import { z } from "zod";
import { LOCATION_SOURCES, type LocationSource } from "../geo/types";
import { isValidPhone } from "../phone";

/**
 * Location source enum — mirrors the DB CHECK on `orders.dropoff_source`
 * and the `LocationSource` type in ../geo/types.
 */
export const locationSourceSchema = z.enum(LOCATION_SOURCES);

/**
 * Order Item Schema
 * Validates individual items in an order
 */
export const orderItemSchema = z.object({
  product_id: z.string().uuid().optional(),
  name: z.string().min(1, "Item name is required"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  price: z.number().min(0).optional(),
  weight: z.number().optional(),
});

export type OrderItem = z.infer<typeof orderItemSchema>;

/**
 * Create Order Schema
 * Validates order creation form data
 */
export const createOrderSchema = z.object({
  // Customer details
  customer_name: z.string().min(1, "Customer name is required"),
  customer_phone: z
    .string()
    .refine((v) => isValidPhone(v), "Valid phone number is required"),

  // Pickup location (Optional, defaults to business location)
  pickup_address: z.string().optional(),
  pickup_lat: z.number().min(-90).max(90).optional(),
  pickup_lng: z.number().min(-180).max(180).optional(),
  pickup_place_id: z.string().optional(),
  pickup_source: locationSourceSchema.optional(),
  pickup_precision: z.string().optional(),
  pickup_contact_name: z.string().optional(),
  pickup_contact_phone: z.string().optional(),
  pickup_time_window_start: z.string().optional(),
  pickup_time_window_end: z.string().optional(),

  // Drop-off location
  dropoff_address: z.string().min(1, "Drop-off address is required"),
  // Structured, verified location (the navigation source of truth once present).
  dropoff_lat: z.number().min(-90).max(90).optional(),
  dropoff_lng: z.number().min(-180).max(180).optional(),
  dropoff_place_id: z.string().optional(),
  dropoff_source: locationSourceSchema.optional(),
  dropoff_precision: z.string().optional(),
  dropoff_contact_name: z.string().optional(),
  dropoff_contact_phone: z.string().optional(),
  dropoff_time_window_start: z.string().optional(),
  dropoff_time_window_end: z.string().optional(),

  // Items
  items: z.array(orderItemSchema).min(1, "At least one item is required"),

  // Notes
  special_instructions: z.string().optional(),
  internal_notes: z.string().optional(),

  // Financials
  total_amount: z.number().min(0, "Total amount cannot be negative").default(0),
  delivery_fee: z.number().min(0, "Delivery fee cannot be negative").default(0),
  payment_method: z.enum(["cod", "jazzcash"]).default("cod"),
  payment_status: z.enum(["unpaid", "paid"]).default("unpaid"),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/**
 * Update Order Schema
 * Validates order update form data (all fields optional for partial updates)
 */
export const updateOrderSchema = createOrderSchema.partial();

export type UpdateOrderInput = z.infer<typeof updateOrderSchema>;

/**
 * Order Status
 */
export const orderStatusSchema = z.enum([
  "pending",
  "confirmed",
  "assigned",
  "picked_up",
  "in_transit",
  "delivered",
  "cancelled",
  "needs_attention",
]);

export type OrderStatus = z.infer<typeof orderStatusSchema>;

/**
 * The definitive transition map for orders.
 *
 * Rules:
 *  - `confirmed` and `picked_up` are deprecated legacy statuses. They intentionally have no exit transitions.
 *  - `assigned -> pending` is exclusively used by the "Report Problem" driver action to surrender the order.
 *  - `needs_attention` indicates cascade exhaustion (no active drivers or all declined).
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["assigned", "needs_attention", "cancelled"],
  confirmed: [], // Deprecated legacy status
  // No `delivered` here on purpose: a delivery that was never picked up cannot
  // have been delivered. The driver app used to offer "Mark Delivered" on an
  // assigned order, which skipped in_transit and left the pickup timestamp
  // unset. `pending` remains for the driver's "Report a problem" hand-back.
  assigned: ["pending", "in_transit", "cancelled"],
  picked_up: [], // Deprecated legacy status
  needs_attention: ["assigned", "cancelled"],
  in_transit: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

/** Whether an order may move from `current` to `target`. */
export function canTransitionTo(
  current: OrderStatus,
  target: OrderStatus,
): boolean {
  return (ORDER_TRANSITIONS[current] ?? []).includes(target);
}

type NullableOrderColumns =
  | "dropoff_lat"
  | "dropoff_lng"
  | "dropoff_place_id"
  | "dropoff_source"
  | "dropoff_precision"
  | "pickup_address"
  | "special_instructions";

/**
 * Full Order type (as returned from database)
 */
export interface Order extends Omit<CreateOrderInput, NullableOrderColumns> {
  id: string;
  order_number: number;
  status: OrderStatus;
  escalation_reason?:
    | "no_active_drivers"
    | "all_declined"
    | "prescription_review"
    | "wrong_address"
    | "customer_unreachable"
    | "customer_refused"
    | null;
  created_at: string;
  updated_at: string;
  pickup_address?: string | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  dropoff_place_id?: string | null;
  dropoff_source?: LocationSource | null;
  dropoff_precision?: string | null;
  special_instructions?: string | null;
  // FK to drivers.id (the only driver column on `orders`)
  assigned_driver_id?: string | null;
  business_id?: string | null;
  customer_id?: string | null;
  // Payment (simple): how the customer pays + whether it's settled
  payment_method: "cod" | "jazzcash";
  payment_status: "unpaid" | "paid";
}
