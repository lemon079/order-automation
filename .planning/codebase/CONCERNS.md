# CONCERNS.md — Technical Debt, Issues & Risks

## 🔴 Critical Gaps (Must Fix Before MVP)

### 1. LLM Choice Mismatch
- **Problem:** `product-plan.md` specifies Claude Sonnet (Anthropic) for best tool-use accuracy and Urdu/mixed-language handling. Current code uses Google Gemini.
- **Risk:** Tool-use reliability differs between models. Clarification loops may behave differently.
- **Location:** `packages/langgraph/src/model.ts`
- **Action:** Decide: stay with Gemini or switch to Claude? Resolve before building production features.

### 2. LangGraph Graph is Incomplete (Only Extract + Validate)
- **Problem:** Current graph (`extract → validate`) is missing 3 critical nodes from the product plan:
  - `save_to_db` — actually persists the order to the database
  - `assign_driver` — auto-assigns best available driver
  - `send_confirmation` — sends WhatsApp confirmation to customer
- **Risk:** Orders are extracted but not fully processed end-to-end.
- **Location:** `packages/langgraph/src/graph.ts`

### 3. No Stateful Conversation (Thread_id / Checkpointer)
- **Problem:** Conversation state is managed manually via `call_transcripts.awaiting_response` column instead of LangGraph's built-in checkpointer. This means:
  - Conversation context is reconstructed by appending strings (fragile)
  - No real multi-turn memory
  - Doesn't match the product plan's `thread_id = {business_id}:{phone}` approach
- **Location:** `apps/web/src/app/api/twilio/whatsapp/route.ts`

### 4. Missing Database Tables
- **Problem:** Several tables from the product plan do not exist in migrations:
  - `businesses` — no business/tenant table (only `organization_members`)
  - `customers` — no customer tracking
  - `drivers` — no driver management table
  - `assignments` — no assignment audit log
- **Risk:** Cannot implement driver assignment, customer tracking, or multi-business isolation without these.
- **Location:** `supabase/migrations/`

### 5. Driver Assignment Not Implemented
- **Problem:** The core business logic (auto-assign driver with fewest active orders) is completely missing. `orders.assigned_driver_id` FK references `auth.users` rather than a `drivers` table.
- **Risk:** The "automated" in "order automation" doesn't work without this.

### 6. No Real-Time Updates
- **Problem:** Dashboard shows static data. No WebSocket or Supabase Realtime subscription.
- **Risk:** Owner must manually refresh to see new orders.
- **Note:** TODO.md captures this as pending work.

## 🟡 Technical Debt

### 7. No Twilio Signature Validation
- **Problem:** The WhatsApp webhook (`/api/twilio/whatsapp/route.ts`) does NOT validate the `X-Twilio-Signature` header. Anyone can POST to the endpoint.
- **Security risk:** High. Must be fixed before production.
- **Fix:** Import `RequestValidator` from `twilio` package and validate before processing.

### 8. Backend Language Deviation from Product Plan
- **Problem:** Product plan specifies Python/FastAPI (to use native LangGraph Python SDK). The implementation uses TypeScript/Next.js + JS LangGraph SDK.
- **Risk:** JS LangGraph SDK is described in the product plan as "less mature." PostgresSaver for Phase 2 may be harder.
- **Decision:** The TS approach is already committed to — phases should accept this deviation and use the TS SDK path.

### 9. Stateless LangGraph (MemorySaver not even used)
- **Problem:** Current implementation doesn't even use LangGraph's `MemorySaver` checkpointer. Conversation state is managed outside LangGraph. This makes the Phase 2 swap to PostgresSaver significantly harder.
- **Action:** Add MemorySaver checkpointer to graph.ts in the next iteration.

### 10. `README.md` is Outdated
- **Problem:** README describes a simple "email/password auth" setup, not the actual order automation system.
- **Low priority** but confusing for future contributors.

### 11. No Error Monitoring
- **Problem:** Only `console.error()` for logging. No structured logging, no Sentry, no error aggregation.
- **Risk:** Silent failures in production.

### 12. Draft Approval Flow Unclear
- **Problem:** `order_drafts` with `status = "pending_review"` are shown in the Drafts page, but the approve/reject server actions (`app/actions/drafts.ts`) need review. When a draft is approved, does it auto-create an order and assign a driver?

### 13. No Organization Creation in Onboarding
- **Problem:** TODO.md notes "implement actual team invite sending (Step 3 of onboarding)" is missing.
- **Location:** `apps/web/src/app/onboarding/page.tsx`

## 🟢 What's Working Well

- Auth flow (Supabase email + magic link) is solid
- Basic WhatsApp webhook receives messages and runs AI extraction
- Monorepo structure with shared packages is clean and scalable
- Zod schemas provide type safety at API boundaries
- Multi-tenant routing pattern (`/org/[orgId]/`) is correct
- Expo driver app skeleton exists (auth + protected routes)
- LangGraph package is properly isolated for future growth

## Architecture Risk: Next.js Long-Running AI Calls

Per TODO.md: AI calls (3-10s each) block the Next.js API route worker.
- **Mitigation planned:** Move Twilio webhook to Supabase Edge Function
- **Until then:** Twilio has a 15-second timeout for webhooks — 3-10s calls are borderline risky under load
