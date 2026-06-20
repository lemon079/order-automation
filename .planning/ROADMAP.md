# ROADMAP.md — WhatsApp Order Automation Platform

## Milestone 1 — Core MVP

**Goal:** End-to-end order automation: customer WhatsApp message → AI extracts → driver auto-assigned → driver delivers → customer confirmed. Business owner sees everything live on dashboard.

**Success criteria:**
- A customer can place an order via WhatsApp in 1-3 messages
- The order appears on the owner's dashboard in real-time
- A driver is automatically assigned and notified on WhatsApp
- The driver can mark orders as picked up and delivered via mobile app
- The owner can view and manage all this from the dashboard

---

## Phase 1 — Foundation: Database Schema & Security

**Goal:** Create all missing database tables and secure the Twilio webhook. Without this, nothing else can be built correctly.

**Plans:**
- [x] 1. Create `businesses` table + link to existing `organization_members`
- [ ] 2. Create `customers`, `drivers`, `assignments` tables with proper RLS
- [ ] 3. Add `business_id` FK to `orders` and `order_drafts` tables (migration)
- [ ] 4. Add `active_order_count` to `drivers` table with trigger to auto-update
- [ ] 5. Implement Twilio webhook signature validation (`X-Twilio-Signature`)
- [ ] 6. Add `GET /health` endpoint (DB connectivity check)

**UAT:**
- All 6 tables exist in Supabase with RLS policies
- Twilio webhook rejects requests without valid signature (returns 403)
- `/health` endpoint returns `{ "status": "ok" }` with DB connection

---

## Phase 2 — LangGraph: Stateful Multi-Turn Conversation

**Goal:** Replace the manual `call_transcripts.awaiting_response` conversation tracking with proper LangGraph checkpointer. Implement thread-based memory so the agent maintains context across multiple WhatsApp messages from the same customer.

**Plans:**
1. Add `MemorySaver` checkpointer to the LangGraph graph with `thread_id = {orgId}:{phone}`
2. Remove manual conversation stitching from whatsapp webhook route
3. Refactor `OrderState` to match product-plan spec: add `phone_number`, `business_id`, `missing_fields`, `order_id`, `reply_text`
4. Add `route_after_extraction` conditional edge: complete → save, incomplete → ask_clarification
5. Implement `ask_clarification` node (surfaces last AI message as reply_text)
6. Add max-messages guard: if `messages.length > 20`, reset thread
7. Write unit tests for `route_after_extraction` with various OrderState shapes

**UAT:**
- Send "Panadol x2 to house 5 DHA" → one message → tool fires immediately, no clarification
- Send "I want medicine" → agent asks for items, then address, then name (max 3 turns)
- Server restart → customer's next message continues naturally (MemorySaver clears, fresh start is acceptable)
- Message thread > 20 messages → agent replies "Let's start over"

---

## Phase 3 — LangGraph: Complete Order Pipeline Nodes

**Goal:** Implement the three missing LangGraph nodes: save_to_db, assign_driver, send_confirmation. These complete the full automated order flow.

**Plans:**
1. Implement `save_to_db` node — upsert customer, create order + items in Supabase
2. Implement `assign_driver` node — fewest active orders SQL query, update `active_order_count`
3. Implement `send_confirmation` node — build confirmation TwiML and WhatsApp message to driver
4. Wire webhook route to use the full graph (`app.ainvoke()` with config)
5. Handle "no active drivers" case — order stays `pending`, dashboard shows alert
6. Handle driver "DONE {id}" WhatsApp reply → mark delivered, decrement `active_order_count`, notify customer

**UAT:**
- Complete order in one message → order saved in DB, driver assigned, customer confirmation sent
- No active drivers → order stays `pending`, no crash
- Driver sends "DONE 42" → order marked delivered, customer receives confirmation
- Driver sends "DONE 9999" (nonexistent) → silently ignored

---

## Phase 4 — Dashboard: Real-Time Kanban Board

**Goal:** Transform the current static dashboard into a live Kanban board that updates instantly via Supabase Realtime as orders flow through the system.

**Plans:**
1. Enable Supabase Realtime on `orders` and `drivers` tables
2. Build Kanban board UI: 4 columns (Pending / Assigned / In Transit / Delivered)
3. Implement Supabase Realtime subscription in dashboard — `order:new`, `order:status_changed`
4. Build `OrderCard` component (order ID, customer name, item count, time elapsed, driver name)
5. Build slide-in order detail panel (full order, customer phone, address + Google Maps link)
6. Build real-time `DriverStatus` sidebar widget (active count, orders per driver)
7. Handle WebSocket reconnection with exponential backoff + `GET /api/orders` resync

**UAT:**
- New WhatsApp order → dashboard Kanban updates within 2 seconds (no refresh)
- Driver marks "Picked up" → card moves to In Transit column in real-time
- Order delivered → card moves to Delivered column in real-time
- Driver panel shows correct active order counts in real-time
- Dashboard works correctly after browser tab comes back from background (reconnect)

---

## Phase 5 — Driver Management: Dashboard CRUD

**Goal:** Give the business owner full control over their driver pool from the dashboard.

**Plans:**
1. Build Drivers page: list of all drivers with status (active/inactive), active order count
2. Add driver form (name, phone, WhatsApp number, toggle active)
3. Wire `POST /api/drivers` and `PATCH /api/drivers/:id` API routes
4. Build "off duty" toggle — excludes driver from auto-assignment
5. Manual reassignment: dropdown on order card to reassign driver
6. Reassignment logic: decrement old driver count, increment new driver count, notify new driver via WhatsApp
7. "Add driver" → driver immediately available in assignment pool

**UAT:**
- Add new driver → appears in list, included in next assignment
- Toggle driver inactive → excluded from auto-assignment
- Manual reassign → old driver decremented, new driver notified via WhatsApp
- All drivers inactive → order stays pending, dashboard shows "Unassigned" badge in red

---

## Phase 6 — Driver Mobile App: Order Management

**Goal:** Give delivery drivers a dead-simple mobile interface to see their assigned orders, navigate to them, and mark them complete.

**Plans:**
1. Build active jobs list screen (Expo) — shows all assigned orders for this driver
2. Build order card component: customer name, delivery address, items list
3. Add "Open in Maps" button → `https://maps.google.com/?q={address}` link
4. Implement "Mark Picked Up" → `PATCH /api/orders/:id/status` with `in_transit`
5. Implement "Mark Delivered" → `PATCH /api/orders/:id/status` with `delivered`
6. Implement Supabase Realtime subscription → new assignment pops as banner notification
7. Implement driver PIN login (4-digit) in the auth screen
8. Wire driver app auth to `drivers` table (not `auth.users` directly)

**UAT:**
- Driver opens app → sees assigned orders immediately
- "Open in Maps" → opens correct address in Google Maps
- "Mark Picked Up" → status changes to `in_transit` on dashboard (real-time)
- "Mark Delivered" → order closes, `active_order_count` decrements, customer gets WhatsApp confirmation
- New assignment while app is open → push banner appears
- PIN login works for registered driver

---

## Phase 7 — Business Onboarding & Multi-Tenancy

**Goal:** Allow a new business to sign up, enter their info, and be ready to receive orders — without manual DB seeding.

**Plans:**
1. Build onboarding wizard step: business name, type (food/pharmacy/grocery/general), Twilio WhatsApp number
2. Create `businesses` record linked to `organizations` on completion
3. Generate and store API key per business (for future use)
4. Build "Twilio Setup" guide screen (how to configure webhook URL in Twilio console)
5. Ensure all new orders are scoped to `business_id` (verify RLS on all tables)
6. Validate `business_id` FK in LangGraph graph invocation path
7. Add Twilio number → business lookup on webhook receive (multi-tenant routing)

**UAT:**
- New signup → complete onboarding → can receive orders from Twilio webhook
- Two businesses on same server → orders are fully isolated by `business_id`
- Webhook for Business A's number cannot see Business B's orders

---

## Phase 8 — LLM Decision & System Prompt Tuning

**Goal:** Resolve the Gemini vs Claude decision and optimize the system prompt for maximum extraction accuracy across business types (pharmacy, food, grocery).

**Plans:**
1. Benchmark Gemini vs Claude Sonnet on 20 sample WhatsApp messages (Urdu, English, mixed)
2. Implement business-type-specific system prompts (food vs pharmacy vs grocery)
3. Add `{business_context}` injection into system prompt from `businesses` table
4. Test multi-language handling (Urdu/English mixed messages)
5. Handle "same as yesterday" ambiguity gracefully
6. Optimize token usage (system prompt size vs extraction quality)
7. Add confidence score threshold logic (auto-confirm vs send to drafts)

**UAT:**
- "Panadol x2 aur Brufen ek box chahiye, DHA Phase 6 House 5" → correctly extracted
- "usual order for Ali" → agent asks for specific items (does not hallucinate)
- Cloud kitchen prompt: extracts food items correctly
- Pharmacy prompt: extracts medicine + dose correctly

---

## Phase 9 — Error Handling, Edge Cases & Production Hardening

**Goal:** Make the system production-ready by handling all known edge cases and adding observability.

**Plans:**
1. Handle Twilio duplicate webhook (idempotency on `call_sid` / `message_sid`)
2. Handle Claude/Gemini API being down → TwiML fallback message
3. Handle DB write failure in save_to_db → log + TwiML error
4. Handle empty/non-text messages (stickers, voice notes in Phase 1) → polite text reply
5. Rate limiting on webhook endpoint (100 req/min per phone)
6. Add structured logging (replace `console.error` with proper logger)
7. Add `GET /health` monitoring endpoint (Supabase + LangGraph check)
8. Handle driver app offline scenario (queue updates, sync on reconnect)
9. Test: two simultaneous messages from same phone (LangGraph optimistic lock)

**UAT:**
- Send duplicate webhook → second webhook has no visible effect (no duplicate order)
- LLM API down → customer receives friendly error message
- Empty message body → 200 OK, no graph invoked
- 200+ rapid messages from same number → rate limiter engages
- `/health` → returns correct status

---

## Phase 10 — End-to-End Testing & MVP Launch

**Goal:** Full end-to-end validation of the complete order flow, performance testing, and deployment to production.

**Plans:**
1. Write Vitest unit tests for `route_after_extraction`, `assign_order`, signature validation
2. Write LangGraph integration tests (complete order in one message, clarification flow)
3. End-to-end manual test checklist (all 6 scenarios from product plan)
4. Seed 2 real business accounts (one pharmacy, one cloud kitchen)
5. Deploy to Vercel (frontend) + ensure Supabase production project is configured
6. Configure Twilio webhook to production URL
7. Smoke test on real WhatsApp number
8. Set up UptimeRobot monitor on `/health`
9. Update README.md to reflect actual product

**UAT:**
- Full E2E: customer WhatsApp → order on dashboard → driver assigned → driver delivered → customer confirmed (< 30 seconds total)
- Dashboard handles 20 simultaneous orders without slowdown
- Driver app works on real mobile device (Android/iOS)
- Production smoke test: real WhatsApp number, real Twilio webhook

---

## Phase 11 — Order History & Search

**Goal:** Add historical order visibility and search so owners can track past orders and spot patterns.

**Plans:**
1. Build order history page with date range filter
2. Implement search by customer name + phone
3. Add order detail view with full timeline (created → assigned → delivered timestamps)
4. Add CSV export of filtered results
5. Add basic metrics cards to dashboard (orders today, orders this week, avg delivery time)
6. Implement `GET /api/orders/history` with pagination

**UAT:**
- Filter by date range → shows only orders in that range
- Search "Ali" → returns all orders with customer name containing "Ali"
- CSV export → downloads correctly formatted file
- Metrics cards update in real-time

---

## Phase 12 — Phase 2 Persistence: LangGraph PostgresSaver

**Goal:** Replace in-memory `MemorySaver` with `AsyncPostgresSaver` so conversation state survives server restarts and scales to multiple workers.

**Plans:**
1. Install `langgraph-checkpoint-postgres` (JS equivalent or implement custom)
2. Create LangGraph checkpoint tables via migration
3. Swap `MemorySaver` for `PostgresSaver` in graph.ts (one-line change)
4. Add TTL mechanism: expire threads older than 24 hours
5. Test: conversation survives server restart
6. Test: multi-worker deployment (if applicable)

**UAT:**
- Start order conversation, restart server, send follow-up → agent remembers context
- Thread older than 24h → fresh thread, agent asks for all fields again
- No regression in extraction accuracy

---

## Backlog (Future Milestones)

- WhatsApp Voice call intake (Twilio Voice → transcription → LangGraph)
- Customer order tracking link (`/track/{orderId}` public status page)
- Menu/catalogue management (owner uploads items, AI maps free-text)
- Repeat order shortcut ("same as last time")
- Multi-language system prompts (Urdu, Arabic)
- Revenue analytics dashboard
- Driver earnings tracker
- React Native native app (replace Expo web)
- Supabase Edge Function for Twilio webhook (decouple from Next.js)
- pgvector for semantic product matching (noted in TODO.md)
- pg_cron for stale draft cleanup

---

*Phases 1-10 = MVP (target: 6 weeks)*
*Phases 11-12 = Growth additions*
*Last updated: June 2026*
