import { useQuery, useMutation, useQueryClient, UseQueryResult, UseMutationResult } from '@tanstack/react-query';
import { apiClient } from '../api-client';
import { queryKeys } from '../query-keys';
import type {
    GetOrdersParams,
    GetOrdersResponse,
    CreateOrderRequest,
    CreateOrderResponse,
    UpdateOrderRequest,
    UpdateOrderResponse,
    GetOrderByIdResponse,
} from '../api-types';

/** Fetch orders with optional org/business/status/date/pagination filters. */
export function useOrders(params?: GetOrdersParams): UseQueryResult<GetOrdersResponse, Error> {
    return useQuery({
        queryKey: queryKeys.orders.list(params),
        queryFn: async () => {
            const response = await apiClient.get<GetOrdersResponse>('/api/orders', {
                params: params
                    ? {
                          orgId: params.orgId,
                          businessId: params.businessId,
                          status: params.status,
                          date: params.date,
                          limit: params.limit,
                          offset: params.offset,
                      }
                    : undefined,
            });
            return response.data;
        },
    });
}

/** Fetch a single order by ID. */
export function useOrder(
    id: string,
    enabled: boolean = true
): UseQueryResult<GetOrderByIdResponse, Error> {
    return useQuery({
        queryKey: queryKeys.orders.detail(id),
        queryFn: async () => {
            const response = await apiClient.get<GetOrderByIdResponse>(`/api/orders/${id}`);
            return response.data;
        },
        enabled: enabled && !!id,
    });
}

/** Create a new order (supports optional `businessId` scoping). */
export function useCreateOrder(): UseMutationResult<
    CreateOrderResponse,
    Error,
    CreateOrderRequest,
    unknown
> {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (orderData: CreateOrderRequest) => {
            const { businessId, ...rest } = orderData;
            const response = await apiClient.post<CreateOrderResponse>('/api/orders', {
                ...rest,
                ...(businessId !== undefined ? { businessId } : {}),
            });
            return response.data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
        },
    });
}

/** Update an existing order with allowed PATCH fields. */
export function useUpdateOrder(): UseMutationResult<
    UpdateOrderResponse,
    Error,
    { id: string; data: UpdateOrderRequest },
    unknown
> {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, data }: { id: string; data: UpdateOrderRequest }) => {
            const response = await apiClient.patch<UpdateOrderResponse>(`/api/orders/${id}`, data);
            return response.data;
        },
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(variables.id) });
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
        },
    });
}

/** Delete an order by ID. */
export function useDeleteOrder(): UseMutationResult<void, Error, string, unknown> {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/api/orders/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.removeQueries({ queryKey: queryKeys.orders.detail(id) });
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
        },
    });
}
