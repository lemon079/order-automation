import type {
  Order,
  OrderStatus,
  CreateOrderInput,
  UpdateOrderInput,
} from "../schemas/order";

/**
 * API Request & Response Types
 * Centralized type definitions for all API endpoints
 */

// ==========================
// Orders API Types
// ==========================

export interface GetOrdersParams {
  orgId?: string;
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
  business_id?: string;
}

export interface CreateOrderResponse extends Order {}

export interface UpdateOrderRequest extends UpdateOrderInput {
  status?: OrderStatus;
  assigned_driver_id?: string | null;
}

export interface UpdateOrderResponse extends Order {}

export interface GetOrderByIdResponse extends Order {}

// ==========================
// Error Response Types
// ==========================

export interface ApiErrorResponse {
  error: string;
  details?: any;
}

export interface ApiError {
  status: number;
  message: string;
  details?: any;
}

// ==========================
// Standard Backend Response
// ==========================

export interface ApiResponse<T = any> {
  status: number;
  data: T | null;
  message: string;
}
