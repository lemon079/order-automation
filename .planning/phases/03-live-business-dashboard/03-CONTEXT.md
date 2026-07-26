# Phase 3: Live Business Dashboard - Context

**Gathered:** 2026-07-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Create a real-time web dashboard for the Business Owner/Manager to view incoming orders and assign drivers. Includes viewing active orders in real time, tracking driver assignments, and allowing manual re-assignment.
</domain>

<decisions>
## Implementation Decisions

### UI Layout
- **D-01:** Kanban Board — Orders will be displayed as cards moving across state columns (e.g., Pending, Assigned, Delivered).

### Live Updates
- **D-02:** Supabase Realtime WebSockets — Instant live updates for incoming orders and state changes.
- **D-03:** Manual Refresh Button — Include a manual refresh button in the UI as a fallback. It must be rate-limited/disabled to allow clicking only once every 30 seconds.

### Driver Assignment UX
- **D-04:** Dropdown Selector — Use a simple dropdown select menu directly inside the Kanban card to assign or re-assign drivers manually.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Architecture
- `.planning/codebase/STRUCTURE.md` — Explains the Turborepo monorepo structure
- `.planning/codebase/STACK.md` — Confirms Next.js App Router and TailwindCSS stack

### Project Setup
- `.planning/PROJECT.md` — Project goals and core values
- `.planning/REQUIREMENTS.md` — Dashboard requirement mappings (DASH-01 to DASH-04)
</canonical_refs>

<specifics>
## Specific Ideas

- The Kanban board should visually represent the lifecycle of the order.
- The refresh button provides peace of mind for the business owner in case they suspect websocket drops.
</specifics>

<deferred>
## Deferred Ideas

None — all discussed areas fit within the phase boundary.
</deferred>

---

*Phase: 03-live-business-dashboard*
*Context gathered: 2026-07-13 via discuss-phase*
