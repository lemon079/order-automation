# Discussion Log: Phase 03-live-business-dashboard

## Q: How should we display the orders on the Live Dashboard?
- Kanban Board (Recommended - clear column states like Pending, Assigned, Delivered)
- Data Table (Denser, better for high volume)
- Card List (Simple vertical feed, similar to existing web UI patterns)
**Selected**: Kanban Board (Recommended - clear column states like Pending, Assigned, Delivered)

## Q: How should the dashboard receive live order updates?
- Supabase Realtime WebSockets (Recommended - instant updates, already using Supabase)
- SWR/React Query Polling (Simpler fallback, checks every few seconds)
**Selected**: supabase realtime websockets and add a button in UI where we can click and refresh on demand. button should work after every 30 seconds

## Q: For manual re-assignment, how should the Business Owner select a driver?
- Dropdown Selector (Recommended - reliable, accessible, simple to implement inside a Kanban card)
- Drag-and-drop (Drag order card to a specific driver's column or area)
- Modal Dialog (Click assign, popup shows available drivers)
**Selected**: Dropdown Selector (Recommended - reliable, accessible, simple to implement inside a Kanban card)
