# Phase 2: LangGraph Core Inventory Validation - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Integrate LangGraph conversational agent (Gemini 2.5 Flash) and Supabase inventory lookup to support natural customer ordering. 

**Scope Update:** Build a very basic chat interface inside the web dashboard under `/org/[orgId]/agent-test` so that the LangGraph agent can be tested directly in the browser before final Twilio WhatsApp webhook integration.

</domain>

<decisions>
## Implementation Decisions

### Testing Chat Interface (Browser-based)
- **D-01:** Create a simple chat testing page at `/org/[orgId]/agent-test` inside the Next.js app.
- **D-02:** Create a Server Action or API route to execute the LangGraph agent on the server and return the conversation messages.
- **D-03:** Store test message threads using the Postgres checkpointer, using a combination of customer session/phone and the business ID.

### Dynamic Business Resolution (Multi-tenancy)
- **D-04:** Dynamically look up the business ID in the database `businesses` table by matching the Twilio `To` number.
- **D-05:** Fallback to a default business ID specified in environment variables (e.g. `DEFAULT_BUSINESS_ID`) if the `To` number is not found.

### Customer Information Gathering
- **D-06:** Extract name and address naturally. If details are missing, prompt politely for the remaining details without enforcing a rigid sequential form.
- **D-07:** Implicitly accept the delivery address string unless it is too short or clearly invalid.

### Inventory Matching & Out-of-Stock
- **D-08:** Present matching product choices and prices to the customer to clarify their selection when multiple matches occur.
- **D-09:** Offer smart recommendations for out-of-stock items by suggesting similar or related items in the database.

### the agent's Discretion
- **D-10:** The agent has discretion on the exact wording of conversational prompts and matching threshold values.
- **D-11:** The agent has discretion on when to trigger human review (HITL) on the dashboard for edge cases (e.g. complex queries or manual intervention requests).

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
- `/org/[orgId]/agent-test` is the main entrypoint for browser-based testing.
- `/api/v1/webhook/whatsapp` is the main entrypoint for Twilio message intake.

</code_context>

<specifics>
## Specific Ideas

- Make the chat test page look like a WhatsApp preview panel, displaying the message list and a side panel with the current state of variables (extracted customer details, matched items, and order status).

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
