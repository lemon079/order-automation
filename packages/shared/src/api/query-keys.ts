import type { GetOrdersParams } from './api-types';

/** Centralized React Query cache key factory. */
export const queryKeys = {
    orders: {
        all: ['orders'] as const,
        lists: () => [...queryKeys.orders.all, 'list'] as const,
        list: (params?: GetOrdersParams) =>
            [...queryKeys.orders.lists(), params ?? {}] as const,
        details: () => [...queryKeys.orders.all, 'detail'] as const,
        detail: (id: string) =>
            [...queryKeys.orders.details(), id] as const,
    },
};
