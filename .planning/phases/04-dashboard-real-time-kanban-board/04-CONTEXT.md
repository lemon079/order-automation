# Phase 4: Dashboard — Real-Time Kanban Board - Context

**Gathered:** June 20, 2026
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers a real-time Kanban board dashboard for active order tracking, driver workload display, manual driver assignment dropdowns, and slide-in drawer details panels.

</domain>

<decisions>
## Implementation Decisions

### Kanban Columns & Layout
- **D-01:** Strictly active delivery pipeline columns: `Pending`, `Assigned`, `In Transit`, and `Delivered`.
- **D-02:** Completed (delivered), cancelled, and draft orders are excluded from the main Kanban board columns to keep it focused on the active delivery lifecycle.
- **D-03:** Column transitions are triggered by explicit action buttons (e.g., "Mark In Transit", "Mark Delivered") on both the cards and the details panel, ensuring touch-device compatibility.

### Real-Time Update Strategy
- **D-04:** Use React Query query invalidation to refetch queries when Supabase Realtime changes occur. This prevents stale states and ensures joined details (like driver names) are populated.
- **D-05:** Subscribe to Supabase Realtime updates on both `orders` and `drivers` tables.

### Driver Assignment UX
- **D-06:** Manual driver assignment is handled via a dropdown/popover menu triggered by an "Assign" button, rather than drag-and-drop.
- **D-07:** The driver dropdown displays workload indicators alongside driver names (e.g., "Bilal (2 active)") to help owners balance workload.

### Order Details Slide-In Drawer
- **D-08:** Clicking an order card opens a slide-in Sheet panel (Shadcn UI).
- **D-09:** Address fields have simple, clickable "Open in Maps" links that open Google Maps search query URLs in a new tab, requiring no paid APIs.
- **D-10:** Include a vertical "Status History Timeline" showing timestamps of events (e.g. Created at, Driver Assigned at, Delivered at).

### Reconnection & Offline Handling
- **D-11:** Display a subtle live status indicator (e.g., blinking green dot for "Live", orange for "Offline/Reconnecting") in the dashboard header.

### the agent's Discretion
- Styling specifics (card margins, padding, shadow variants)
- Loading skeleton designs
- React Query invalidation delay/batching strategy

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core Platform Config & State
- `.planning/PROJECT.md` — Project context and vision
- `.planning/ROADMAP.md` — Success criteria for Phase 4
- `.planning/STATE.md` — Current codebase status and accomplishments

### Database Schema
- `supabase/migrations/` — Current migrations and schema structure
- `packages/langgraph/src/state.ts` — Definition of order structure and status properties

</canonical_refs>

<specifics>
## Specific Ideas

- Google Maps query URL format: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
- Status Indicator dot: green blinking using Tailwind CSS `animate-pulse`.

</specifics>

<deferred>
## Deferred Ideas

- Drag-and-Drop Kanban interactions (deferred to v2)
- Paid/Embedded Maps integration (deferred to v2)

</deferred>

---

*Phase: 04-dashboard-real-time-kanban-board*
*Context gathered: June 20, 2026*
