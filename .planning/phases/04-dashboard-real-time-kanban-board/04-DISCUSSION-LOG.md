# Phase 4 Discussion Log: Dashboard — Real-Time Kanban Board

**Date:** June 20, 2026

## Q&A Session

### Column Structure & Transitions
- **Q:** Should the Kanban board columns be strictly limited to the active delivery pipeline (Pending, Assigned, In Transit, Delivered), or should we include columns for Cancelled and Drafts?
  - **A:** (Recommended) Strictly active delivery pipeline (Pending, Assigned, In Transit, Delivered) — Keep Cancelled and Drafts in separate tabs or lists to avoid cluttering the Kanban board.
- **Q:** How should status transitions be triggered on the Kanban board?
  - **A:** (Recommended) Action buttons only — Provide clear transition buttons (e.g. "Mark In Transit", "Mark Delivered") on both the order card and the slide-in detail panel. This keeps the UX clean and extremely reliable on tablets and touch devices.

### Real-Time Updates Strategy
- **Q:** How should the dashboard update when a real-time table change event is received from Supabase?
  - **A:** (Recommended) React Query Invalidation — When a Supabase Realtime INSERT/UPDATE event is received, trigger a React Query cache invalidation to refetch the data. This guarantees that joined records (driver names, customer details) are fetched cleanly and correctly.
- **Q:** Which database tables should we subscribe to for real-time updates?
  - **A:** (Recommended) Subscribe to both "orders" and "drivers" — Subscribing to both tables ensures that the Kanban cards, order statuses, and driver workload counts on the sidebar are all perfectly synchronized in real-time.

### Driver Assignment UX
- **Q:** How should the manual driver assignment/reassignment interaction be handled in the dashboard?
  - **A:** (Recommended) Dropdown / Popover Menu — Click an "Assign" or driver name button on the card or within the slide-in details panel to select a driver from a clean list. This works flawlessly on desktops, tablets, and phones.
- **Q:** Should the driver assignment dropdown show each driver's current workload (active order count)?
  - **A:** (Recommended) Show workload indicators — Display each driver's active order count next to their name (e.g., "Bilal (2 active)") to help the owner balance workloads during manual reassignment.

### Order Details & Drawer Presentation
- **Q:** How should we display and link the pickup/dropoff addresses to Google Maps in the slide-in details panel?
  - **A:** (Recommended) Google Maps Search Links — Add clean "Open in Maps" buttons next to pickup and dropoff addresses that open Google Maps in a new tab with the address as a query. This is fast, responsive, and requires no paid APIs or API keys.
- **Q:** What level of status history or audit trail should we display in the order details panel?
  - **A:** (Recommended) Status History Timeline — Show a clean vertical log of events, e.g., "Order Created" (timestamp), "Driver Bilal Assigned" (timestamp), and "Order Delivered" (timestamp) to help track delivery performance.

### Reconnection & Offline Handling
- **Q:** How should the dashboard communicate connection drops and re-subscriptions to the user?
  - **A:** (Recommended) Dashboard Connection Badge — Display a small, subtle status dot in the header (e.g., green blinking dot for "Live", orange for "Offline/Reconnecting"). This visually assures the business owner that they are receiving live orders.
