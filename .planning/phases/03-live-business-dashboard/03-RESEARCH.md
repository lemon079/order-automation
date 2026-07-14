# Phase 3: Live Business Dashboard - Research

## Overview
This document outlines the technical approach to implementing the Live Business Dashboard (Phase 3). It incorporates user decisions from `03-CONTEXT.md` and provides the necessary background for the planning phase.

## 1. Kanban Board Implementation
- **Layout**: The UI will use a standard Kanban layout with three main columns: `Pending`, `Assigned`, and `Delivered` (or `Out for Delivery`).
- **Styling**: Tailwind CSS will be used to create the column layout (e.g., `grid-cols-3` or flexbox) and individual order cards.
- **Card Content**: Each order card needs to display the customer name, order details (items), address, and the current driver assignment.
- **Interactions**: Instead of drag-and-drop, driver assignment will happen via a `<select>` dropdown inside each card. When a driver is selected, the database updates, which will trigger a Realtime event to visually move the card to the `Assigned` column.

## 2. Supabase Realtime WebSockets
To achieve the "Live Updates" requirement without constant polling, we will utilize Supabase's Realtime feature.
- **Setup**: The client needs to subscribe to the `orders` table using `@supabase/supabase-js`.
- **Implementation**:
  ```typescript
  import { createClient } from '@supabase/supabase-js'
  
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  
  // Inside a React useEffect:
  const channel = supabase
    .channel('public:orders')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, payload => {
      // Handle insert, update, delete
      // E.g., re-fetch orders or optimistic UI update
    })
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
  ```
- **Security**: The client must use the Anon key, and Row Level Security (RLS) policies on the `orders` table must restrict reads to the authenticated business owner, or if no auth exists yet, filter by `business_id`. 

## 3. Rate-Limited Manual Refresh Button
The user requested a fallback manual refresh button that works only every 30 seconds.
- **Implementation**: 
  - A React state variable (e.g., `lastRefreshedAt`) or a `useRef` can track the timestamp.
  - A `disabled` state on the button evaluates `Date.now() - lastRefreshedAt < 30000`.
  - Clicking the button triggers a hard re-fetch of the orders from Supabase.

## 4. Driver Assignment (Dropdown)
- **Data Source**: The dropdown needs a list of available drivers. We need a way to fetch drivers (either from a `drivers` table or a `users` table filtered by role).
- **Action**: When a business owner selects a driver from the dropdown on a pending order:
  - An `UPDATE` query is sent to Supabase: `UPDATE orders SET driver_id = 'xyz', status = 'assigned' WHERE id = '123'`.
  - The Realtime subscription catches this update and moves the order card to the `Assigned` column for all connected dashboard clients.

## Validation Architecture
- **Realtime**: Can be validated by opening the dashboard in two separate browser tabs and updating an order in one tab to see if it reflects instantly in the other.
- **Refresh Limit**: Can be validated by clicking the refresh button and observing it enter a disabled state for exactly 30 seconds.
