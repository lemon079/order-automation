# Phase 2: LangGraph Core Inventory Validation - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Integrate Twilio WhatsApp webhook, LangGraph conversational agent (Gemini 2.5 Flash), and Supabase inventory lookup to support natural customer ordering. Extract customer details (Name, Address, Phone), check inventory in database, and finalize the order.

</domain>

<decisions>
## Implementation Decisions

### Dynamic Business Resolution (Multi-tenancy)
- **D-01:** Dynamically look up the business ID in the database `businesses` table by matching the Twilio `To` number.
- **D-02:** Fallback to a default business ID specified in environment variables (e.g. `DEFAULT_BUSINESS_ID`) if the `To` number is not found.

### Customer Information Gathering
- **D-03:** Extract name and address naturally. If details are missing, prompt politely for the remaining details without enforcing a rigid sequential form.
- **D-04:** Implicitly accept the delivery address string unless it is too short or clearly invalid.

### Inventory Matching & Out-of-Stock
- **D-05:** Present matching product choices and prices to the customer to clarify their selection when multiple matches occur.
- **D-06:** Offer smart recommendations for out-of-stock items by suggesting similar or related items in the database.

### the agent's Discretion
- **D-07:** The agent has discretion on the exact wording of conversational prompts and matching threshold values.
- **D-08:** The agent has discretion on when to trigger human review (HITL) on the dashboard for edge cases (e.g. complex queries or manual intervention requests).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Database Schema & Architecture
- `supabase/migrations/20260620_01_create_businesses_customers_drivers.sql` — Businesses, customers, and drivers table schema.
- `supabase/migrations/20260713173957_phase3_dashboard.sql` — Dashboard / orders SQL schema.

### Core Implementation
- `apps/web/src/app/api/v1/webhook/whatsapp/route.ts` — Twilio webhook endpoint.
- `apps/web/src/lib/agent/tools.ts` — Current agent tools (`check_inventory`, `finalize_order`).
- `apps/web/src/lib/agent/nodes.ts` — LangGraph nodes (`callModel`, `shouldContinue`, `humanReview`).
- `apps/web/src/lib/agent/graph.ts` — StateGraph configuration.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `getAppGraph()` in `apps/web/src/lib/agent/graph.ts` — Lazy instantiation helper for compiled LangGraph agent.
- `getSupabase()` in `apps/web/src/lib/agent/tools.ts` — Lazy instantiation helper for service-role Supabase client.

### Established Patterns
- Lazy load of Twilio, Supabase, and LangGraph connections to prevent breaking Next.js build-time static generation.
- Human review is managed by pausing graph execution using LangGraph `interrupt()`.

### Integration Points
- `/api/v1/webhook/whatsapp` is the main entrypoint for Twilio message intake.

</code_context>

<specifics>
## Specific Ideas

- Ensure clean multi-tenant message processing by matching Twilio incoming `To` parameters against `businesses.twilio_number`.

</specifics>

<deferred>
## Deferred Ideas

- Relational `order_items` mapping (orders currently store items list as JSONB).
- WhatsApp templates or automated notifications for delivery updates (out for delivery, delivered) — deferred to Phase 5.
- Voice intake (Twilio Voice + Whisper) — deferred to Phase 13.

</deferred>

---

*Phase: 02-langgraph-core-inventory-validation*
*Context gathered: 2026-07-18*
