# Roadmap: WhatsApp Order Automation Platform

## Overview

From a brownfield Next.js monorepo with working auth and a basic WhatsApp webhook → full end-to-end order automation: customer messages → AI extracts order → live Kanban dashboard → driver auto-assigned → driver delivers via mobile app → customer confirmed. 12 focused phases build the system bottom-up, starting with database schema and security, then completing the LangGraph agent pipeline, wiring real-time updates, and shipping a production-ready MVP.

## Phases

- [x] **Phase 1: Foundation — DB Schema & Security** - Create all missing tables (businesses, customers, drivers, assignments) and secure the Twilio webhook
- [x] **Phase 2: LangGraph — Stateful Multi-Turn Conversation** - Add MemorySaver checkpointer with thread_id and conditional edges for clarification loop
- [x] **Phase 3: LangGraph — Complete Order Pipeline** - Implement save_to_db, assign_driver, send_confirmation nodes; close the full automated loop
- [x] **Phase 4: Dashboard — Real-Time Kanban Board** - Supabase Realtime subscriptions + live Kanban with order cards and driver status
- [ ] **Phase 5: Driver Management — Dashboard CRUD** - Add/remove/toggle drivers, manual reassignment, driver availability
- [ ] **Phase 6: Driver Mobile App — Order Management** - Job list, mark delivered, PIN login, real-time push in Expo app
- [ ] **Phase 7: Business Onboarding & Multi-Tenancy** - Self-serve onboarding wizard, business_id scoping, Twilio routing per business
- [ ] **Phase 8: LLM Decision & System Prompt Tuning** - Benchmark Gemini vs Claude, business-type prompts, multi-language handling
- [ ] **Phase 9: Error Handling & Production Hardening** - Idempotency, rate limiting, structured logging, edge cases
- [ ] **Phase 10: E2E Testing & MVP Launch** - Vitest unit tests, integration tests, production deploy, smoke test
- [ ] **Phase 11: Order History & Search** - Historical order view, search, CSV export, metrics cards
- [ ] **Phase 12: LangGraph PostgresSaver — Phase 2 Persistence** - Swap MemorySaver for PostgresSaver, TTL, multi-worker support

## Phase Details

### Phase 1: Foundation — DB Schema & Security
**Goal**: Create all missing database tables and secure the Twilio webhook. Without this foundation, no other phase can be built correctly.
**Depends on**: Nothing
**Requirements**: [REQ-DB-001, REQ-DB-002, REQ-DB-003, REQ-DB-004, REQ-SEC-001, REQ-SEC-002]
**Success Criteria** (what must be TRUE):
  1. All 6 tables exist in Supabase with correct columns and RLS policies: businesses, customers, drivers, orders (updated), order_items, assignments
  2. Twilio webhook rejects requests without valid X-Twilio-Signature header (returns 403)
  3. orders table has business_id FK and organization linkage
  4. drivers table has active_order_count with auto-update trigger
  5. GET /health endpoint returns { "status": "ok" } with live DB check
**Plans**:
- [x] 01-01: Create businesses, customers, drivers tables with RLS and indexes
- [x] 01-02: Create assignments table; add business_id FK to orders and order_drafts; add active_order_count trigger to drivers
- [x] 01-03: Implement Twilio webhook signature validation; add GET /health endpoint

### Phase 2: LangGraph — Stateful Multi-Turn Conversation
**Goal**: Replace manual call_transcripts conversation stitching with proper LangGraph MemorySaver checkpointer. Implement thread-based memory and conditional edges for the clarification loop.
**Depends on**: Phase 1
**Requirements**: [REQ-AG-001, REQ-AG-002, REQ-AG-003]
**Success Criteria** (what must be TRUE):
  1. Sending "Panadol x2 to house 5 DHA" in one message causes tool to fire immediately (no clarification)
  2. Sending "I want medicine" triggers max 3 follow-up questions (one per missing field: items, address, name)
  3. thread_id format is {orgId}:{phone} — each customer+business combo has isolated state
  4. Messages > 20 in one thread causes a polite reset reply
  5. Manual call_transcripts.awaiting_response logic is removed from webhook
**Plans**: TBD

### Phase 3: LangGraph — Complete Order Pipeline
**Goal**: Implement the three missing nodes (save_to_db, assign_driver, send_confirmation) to close the full automated order loop end-to-end.
**Depends on**: Phase 2
**Requirements**: [REQ-AG-004, REQ-AG-005, REQ-AG-006, REQ-DRV-001]
**Success Criteria** (what must be TRUE):
  1. A complete WhatsApp message saves an order to DB, assigns a driver, and sends TwiML confirmation — all in one invocation
  2. No active drivers → order stays "pending", no crash or unhandled error
  3. Driver sends "DONE 42" → order marked delivered, active_order_count decremented, customer receives WhatsApp confirmation
  4. Driver sends "DONE 9999" (nonexistent) → silently ignored with 200 OK
**Plans**:
- [x] 03-01: Implement database save, driver workload assignment, confirmation formatting, and driver done command interceptor


### Phase 4: Dashboard — Real-Time Kanban Board
**Goal**: Transform the static dashboard into a live Kanban board that updates instantly via Supabase Realtime as orders flow through the system.
**Depends on**: Phase 3
**Requirements**: [REQ-UI-001, REQ-UI-002, REQ-UI-003, REQ-RT-001]
**Success Criteria** (what must be TRUE):
  1. New WhatsApp order appears on Kanban board within 2 seconds (no page refresh)
  2. Order card moves columns automatically when status changes (assigned → in_transit → delivered)
  3. Driver panel shows real-time active order counts
  4. Dashboard correctly reconnects after browser tab returns from background
  5. Clicking an order card shows full detail slide-in panel with customer phone and Google Maps link
**Plans**:
- [x] 04-01: Real-time Kanban board, driver reassignment, detail sheet, Vitest helpers, drivers API, assignment audit logging

### Phase 5: Driver Management — Dashboard CRUD
**Goal**: Give the business owner full control over their driver pool — add, toggle, and manually reassign from the dashboard.
**Depends on**: Phase 4
**Requirements**: [REQ-DRV-002, REQ-DRV-003, REQ-DRV-004]
**Success Criteria** (what must be TRUE):
  1. Owner can add a new driver (name, phone, WhatsApp number) and the driver immediately enters the assignment pool
  2. Toggling a driver "off duty" excludes them from auto-assignment
  3. Manual reassign updates old driver count, new driver count, and sends WhatsApp notification to new driver
  4. All drivers inactive → order stays pending, dashboard shows "Unassigned" badge in red
**Plans**: TBD

### Phase 6: Driver Mobile App — Order Management
**Goal**: Give delivery drivers a dead-simple mobile interface in Expo to see assignments, navigate, and mark orders complete.
**Depends on**: Phase 5
**Requirements**: [REQ-MOB-001, REQ-MOB-002, REQ-MOB-003, REQ-MOB-004]
**Success Criteria** (what must be TRUE):
  1. Driver opens app → sees only their assigned orders immediately
  2. "Open in Maps" opens correct delivery address in Google Maps app
  3. "Mark Picked Up" → order moves to in_transit on dashboard (real-time, < 3s)
  4. "Mark Delivered" → order closes, active_order_count decrements, customer gets WhatsApp confirmation
  5. New assignment while app is open → banner notification appears
  6. 4-digit PIN login authenticates against drivers table
**Plans**:
- [x] 06-01: PIN login, Next.js REST API, JWT session persistence, order list, status update action, address maps linking

### Phase 7: Business Onboarding & Multi-Tenancy
**Goal**: Allow a new business to sign up and immediately start receiving orders, without manual DB seeding.
**Depends on**: Phase 6
**Requirements**: [REQ-MT-001, REQ-MT-002, REQ-MT-003]
**Success Criteria** (what must be TRUE):
  1. New signup → complete onboarding wizard (business name, type, Twilio number) → can receive orders
  2. Two businesses on same deployment → orders fully isolated by business_id (RLS verified)
  3. Twilio webhook routes incoming message to correct business based on Twilio "To" number
**Plans**: TBD

### Phase 8: LLM Decision & System Prompt Tuning
**Goal**: Resolve the Gemini vs Claude decision and optimize system prompts for maximum extraction accuracy across business types.
**Depends on**: Phase 7
**Requirements**: [REQ-AI-001, REQ-AI-002]
**Success Criteria** (what must be TRUE):
  1. Benchmark complete: decision made on Gemini vs Claude with documented accuracy comparison
  2. Urdu/English mixed message ("Panadol x2 aur Brufen ek box chahiye, DHA Phase 6") correctly extracted
  3. Business-type-specific prompts active (food vs pharmacy vs grocery extracts correct fields)
  4. "Same as yesterday" triggers clarification (no hallucination of previous orders)
**Plans**: TBD

### Phase 9: Error Handling & Production Hardening
**Goal**: Make the system production-ready: idempotency, rate limiting, observability, all edge cases handled.
**Depends on**: Phase 8
**Requirements**: [REQ-ERR-001, REQ-ERR-002, REQ-ERR-003]
**Success Criteria** (what must be TRUE):
  1. Duplicate Twilio webhook (same message_sid) → no duplicate order created
  2. LLM API down → customer receives friendly error message in WhatsApp
  3. Empty or non-text message body → 200 OK, no graph invoked
  4. 200+ rapid messages from same number → rate limiter engages (429 or silent drop)
  5. /health returns correct status with DB and LangGraph check
**Plans**: TBD

### Phase 10: E2E Testing & MVP Launch
**Goal**: Full end-to-end validation, test coverage, production deployment, and smoke test on real WhatsApp number.
**Depends on**: Phase 9
**Requirements**: [REQ-TEST-001, REQ-PROD-001]
**Success Criteria** (what must be TRUE):
  1. Vitest unit tests pass for route_after_extraction, assign_order, signature validation
  2. LangGraph integration test: complete order in one message asserts order_id not null
  3. Full E2E: real WhatsApp message → order on dashboard → driver assigned → driver delivered → customer confirmed (< 30 seconds)
  4. Production smoke test on real Twilio number passes
  5. UptimeRobot monitor on /health configured
**Plans**: TBD

### Phase 11: Order History & Search
**Goal**: Add historical order visibility and search so owners can track past orders and spot patterns.
**Depends on**: Phase 10
**Requirements**: [REQ-HIST-001]
**Success Criteria** (what must be TRUE):
  1. Date range filter shows only orders in that range
  2. Search by customer name or phone returns matching results
  3. CSV export downloads correctly formatted file with all fields
  4. Metrics cards (orders today, this week, avg delivery time) update in real-time
**Plans**: TBD

### Phase 12: LangGraph PostgresSaver — Phase 2 Persistence
**Goal**: Replace in-memory MemorySaver with PostgresSaver so conversation state survives server restarts.
**Depends on**: Phase 11
**Requirements**: [REQ-PERS-001]
**Success Criteria** (what must be TRUE):
  1. Start order conversation, restart server, send follow-up → agent remembers context
  2. Thread older than 24h → fresh thread (TTL enforced)
  3. No regression in extraction accuracy compared to MemorySaver
**Plans**: TBD

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation — DB Schema & Security | 3/3 | Complete | 2026-06-20 |
| 2. LangGraph — Stateful Multi-Turn | 1/1 | Complete | 2026-06-20 |
| 3. LangGraph — Complete Order Pipeline | 1/1 | Complete | 2026-06-20 |
| 4. Dashboard — Real-Time Kanban | 1/1 | Complete | 2026-06-20 |
| 5. Driver Management — Dashboard CRUD | 0/0 | Not started | - |
| 6. Driver Mobile App — Order Management | 1/1 | Complete | 2026-06-21 |
| 7. Business Onboarding & Multi-Tenancy | 0/0 | Not started | - |
| 8. LLM Decision & Prompt Tuning | 0/0 | Not started | - |
| 9. Error Handling & Production Hardening | 0/0 | Not started | - |
| 10. E2E Testing & MVP Launch | 0/0 | Not started | - |
| 11. Order History & Search | 0/0 | Not started | - |
| 12. LangGraph PostgresSaver | 0/0 | Not started | - |
