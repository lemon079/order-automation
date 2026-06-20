# ARCHITECTURE.md — System Architecture

## Pattern

**Turborepo Monorepo** with 3 apps + 3 shared packages.

```
order-automation/          ← monorepo root (npm workspaces + turbo)
├── apps/
│   ├── web/               ← Next.js 15 App Router (owner dashboard + API)
│   └── driver/            ← Expo React Native (driver mobile app)
├── packages/
│   ├── langgraph/         ← AI agent package (LangGraph)
│   ├── shared/            ← DB clients, schemas, API hooks
│   └── ui/                ← Shared Shadcn UI components
```

## Data Flow

### WhatsApp Order Intake (Current)
```
Customer WhatsApp
  → Twilio → POST /api/twilio/whatsapp (Next.js API Route)
    → Supabase: check call_transcripts for conversation
    → @repo/langgraph: executeCallIntake(transcriptId, transcript)
      → extractOrderNode (Gemini LLM)
      → validateOrderNode (Gemini LLM)
    → if errors: update call_transcripts(awaiting_response=true), TwiML reply
    → if valid: insert order_drafts, TwiML confirmation
```

### WhatsApp Order Intake (Per Product Plan — Target State)
```
Customer WhatsApp
  → Twilio → POST /webhook/whatsapp
    → Validate Twilio signature
    → Check if driver reply → handleDeliveryConfirmation()
    → else → LangGraph OrderGraph.invoke(state, {thread_id: bizId:phone})
      → extract_order (Claude + save_order tool)
      → [save_to_db | ask_clarification]
      → assign_driver (fewest-orders algorithm)
      → send_confirmation (TwiML + WebSocket notify)
```

### Dashboard Owner Flow
```
Owner Browser
  → GET /org/[orgId]/dashboard (Next.js SSR)
    → Supabase RLS queries for this org's orders/drivers
  → Supabase Realtime subscription (planned) → live updates
```

### Driver App Flow
```
Driver Phone (Expo)
  → Login with PIN
  → View assigned orders via Supabase query
  → Mark "Picked Up" / "Delivered" → PATCH order status
  → Supabase Realtime (planned) → push new assignments
```

## Layers

| Layer | Implementation | Location |
|-------|---------------|----------|
| Presentation | Next.js pages (RSC + Client) | `apps/web/src/app/` |
| API | Next.js Route Handlers | `apps/web/src/app/api/` |
| AI Agent | LangGraph StateGraph | `packages/langgraph/src/` |
| Server Actions | Next.js Server Actions | `apps/web/src/app/actions/` |
| Data Access | Supabase JS Client | `packages/shared/src/supabase/` |
| Schemas/Types | Zod schemas + TypeScript | `packages/shared/src/schemas/` |
| Auth | Supabase Auth + middleware | `packages/shared/src/supabase/middleware.ts` |

## Multi-tenancy

Current: `organization_members` table maps users to organizations.
Dashboard routes: `/org/[orgId]/...` — org ID is in URL.

Per product plan: `business_id` FK on every table, LangGraph `thread_id = {business_id}:{phone}`.

**Gap:** The database migration (`20260119_create_orders_table.sql`) does not include `business_id` or `organization_id` on the `orders` table — it references `auth.users` directly for `assigned_driver_id`. This needs to be aligned.

## WebSocket / Real-time

**Current:** None implemented yet. Dashboard is static (no live updates).

**Planned (product plan):**
- Python WebSocket server for bidirectional events
- OR Supabase Realtime (TODO.md preference — simpler for current stack)
- Events: `order:new`, `order:assigned`, `order:status_changed`, `assignment:new`, `driver:status`

## LangGraph Agent (Current vs Target)

### Current State
```typescript
// packages/langgraph/src/graph.ts
StateGraph(CallIntakeState)
  .addNode("extractOrder", extractOrderNode)    // Gemini: extract name/address/items
  .addNode("validateOrder", validateOrderNode)   // Gemini: validate + flag missing fields
  .addEdge(START, "extractOrder")
  .addEdge("extractOrder", "validateOrder")
  .addEdge("validateOrder", END)
```

**Checkpointing:** None (stateless per call — conversation state managed in `call_transcripts` table manually)

### Target State (Per Product Plan)
```python
StateGraph(OrderState)
  extract_order → [save_to_db | ask_clarification]
  save_to_db → assign_driver → send_confirmation → END
  ask_clarification → END (wait for next message)
```
**Checkpointing:** LangGraph MemorySaver → PostgresSaver (Phase 2)

## Key Architecture Decisions Made

| Decision | Current | Target |
|----------|---------|--------|
| LLM | Google Gemini | Claude Sonnet (Anthropic) — per product plan |
| Backend language | TypeScript/Next.js | TypeScript/Next.js (deviates from product plan's Python/FastAPI) |
| Conversation state | Manual DB (`call_transcripts`) | LangGraph checkpointer |
| Real-time | Not implemented | Supabase Realtime or WebSocket |
| Driver app | Expo (React Native) | Expo (matches Phase 3 of product plan) |
