import type {
  Order,
  OrderStatus,
  CreateOrderInput,
} from "../schemas/order";

export interface GetOrdersParams {
  orgId?: string;
  businessId?: string;
  status?: OrderStatus;
  date?: string;
  limit?: number;
  offset?: number;
}

export interface GetOrdersResponse {
  orders: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateOrderRequest extends CreateOrderInput {
  orgId?: string;
  businessId?: string;
  business_id?: string;
}

export interface CreateOrderResponse extends Order {}

export interface UpdateOrderRequest {
  status?: OrderStatus;
  assigned_driver_id?: string | null;
  payment_status?: "unpaid" | "paid";
  payment_method?: "cod" | "jazzcash";
  dropoff_address?: string;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  special_instructions?: string | null;
  internal_notes?: string | null;
}

export interface UpdateOrderResponse extends Order {}

export interface GetOrderByIdResponse extends Order {}

export interface ApiErrorResponse {
  error: string;
  details?: unknown;
}

export interface ApiError {
  status: number;
  message: string;
  details?: unknown;
}

/**
 * Error thrown by {@link createApiClient} for HTTP, network, and request errors.
 */
export class ApiRequestError extends Error implements ApiError {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export interface ApiResponse<T = unknown> {
  status: number;
  data: T | null;
  message: string;
}
