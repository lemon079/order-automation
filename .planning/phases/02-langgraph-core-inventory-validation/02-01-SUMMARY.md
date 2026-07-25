---
phase: 02
plan: 02-01
one_liner: "Tool-calling LangGraph agent (Gemini 2.5 Flash) with check_inventory + finalize_order tools, Postgres checkpointer, and human-in-the-loop interrupt."
status: complete
backfilled: true
completed: "2026-07-13"
---

# Phase 2 Summary: LangGraph Agent & Inventory

> **Note:** Backfilled on 2026-07-14 from the shipped code and HANDOVER.md.

## What Was Built

The canonical order-intake agent lives in `apps/web/src/lib/agent/`:

- **`graph.ts`** — a `StateGraph` (`agent → tools → agent`, then `review`)
  compiled with a `PostgresSaver` checkpointer (memory persistence keyed by
  WhatsApp thread). Now built lazily via `getAppGraph()` so it doesn't open a DB
  pool at import/build time.
- **`nodes.ts`** — `callModel` uses `ChatGoogleGenerativeAI` with
  **`gemini-3.6-flash`** (`@langchain/google-genai`), bound to the agent tools,
  driven by a WhatsApp-receptionist system prompt. `shouldContinue` routes to
  tools while the model emits tool calls. `humanReview` uses LangGraph
  `interrupt()` for human-in-the-loop on edge cases.
- **`tools.ts`** — two tools over Supabase (service-role, `business_id`-scoped):
  - `check_inventory` — searches the `products` catalog for stock/price.
  - `finalize_order` — upserts the customer and inserts the `orders` row
    (JSONB items) so it appears on the dashboard.
    The Supabase client is created lazily (`getSupabase()`).
- **Webhook** — `apps/web/src/app/api/v1/webhook/whatsapp/route.ts` validates
  the Twilio signature (production), fires the agent as a background task, and
  returns 200 immediately to satisfy Twilio's 15s timeout.

## Requirements Addressed

- REQ-2 — LangGraph + Gemini 2.5 Flash intake, inventory checks, order
  finalization.

## Verified

- `next build` compiles the agent + webhook route cleanly (lazy init).
- Agent binds tools and persists conversation state via Postgres checkpointer.

## Follow-ups / Known Gaps

- `business_id` is currently hardcoded in the v1 webhook — real lookup by the
  inbound Twilio "To" number is deferred to multi-tenancy hardening.
- A second, older prompt-based agent exists in `packages/langgraph`
  (`@repo/langgraph`) wired to `/api/twilio/whatsapp`. The tool-calling agent
  here is canonical per HANDOVER.md; the older path should be reconciled/retired
  in a later cleanup.
- `finalize_order` stores items as JSONB only; relational `order_items` mapping
  is a noted future enhancement.
