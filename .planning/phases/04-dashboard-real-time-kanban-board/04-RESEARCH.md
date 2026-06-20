# Phase 4 Research: Dashboard — Real-Time Kanban Board

Technical research and patterns for building the real-time Kanban dashboard, integrating Supabase Realtime, handling query invalidation, and UI states.

## Supabase Realtime Subscriptions
To receive updates for the `orders` and `drivers` tables in real-time, we initialize the client-side client from `@repo/shared/supabase/client` and subscribe to PostgreSQL changes:

```typescript
import { createClient } from "@repo/shared/supabase/client";

const supabase = createClient();

const channel = supabase
  .channel("realtime-dashboard")
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "orders" },
    (payload) => {
      console.log("Realtime order update:", payload);
      // Invalidate queries to fetch updated joins
    }
  )
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "drivers" },
    (payload) => {
      console.log("Realtime driver update:", payload);
      // Invalidate queries to fetch updated workloads
    }
  )
  .subscribe((status) => {
    // Track connection status: 'SUBSCRIBED', 'TIMED_OUT', 'CLOSED', 'CHANNEL_ERROR'
  });
```

### Connection State Monitoring
The subscription status returned in the `.subscribe((status) => ...)` callback gives us a reliable way to monitor the WebSocket link state:
- `'SUBSCRIBED'`: Connection is active.
- `'TIMED_OUT'` or `'CLOSED'`: Lost connection, attempting to reconnect.
- `'CHANNEL_ERROR'`: Subscription failed.

We can capture this status in client-side state to drive our connection status indicator badge (blinking green for active, pulsing orange for connecting/offline).

## React Query Cache Invalidation
Because the Supabase Realtime payload only includes the raw table row (e.g. `customer_id` and `assigned_driver_id` IDs, rather than joined `customer.name` or `driver.name`), we must trigger a React Query cache refetch on PostgreSQL change events.

When an event fires, we call:
```typescript
const queryClient = useQueryClient();

// Invalidate orders list queries
queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
```

This guarantees that the dashboard queries the backend, getting the correct relations and joined data for customer and driver names.

## Google Maps Search Queries
To link addresses to Google Maps in a responsive, cost-free, and API-key-free manner, we construct search links:
```typescript
const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
```

This works natively on all web and mobile browsers.

## Timeline Audit Trail
We can build a vertical order status history timeline by reading:
1. `orders.created_at` — Order created timestamp.
2. `assignments.created_at` — Driver assigned timestamp.
3. `assignments.delivered_at` (or `orders.updated_at` / Twilio webhook update) — Order delivered timestamp.

We will fetch the `assignments` audit log for the active order to populate the timeline.
