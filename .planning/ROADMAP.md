# Project Roadmap: Order Automation

This document outlines the core phases for building the automated WhatsApp ordering system.

## Phase 1: Foundation (Completed)
**Goal:** Webhook foundation, database schema, and initial project structure setup.
**Requirements Addressed:** REQ-1

## Phase 2: LangGraph Agent & Inventory (Completed)
**Goal:** Integrate LangGraph and Gemini 2.5 Flash to handle incoming WhatsApp messages, check inventory, and finalize orders.
**Requirements Addressed:** REQ-2

## Phase 3: Live Business Dashboard (Completed)
**Goal:** Create a real-time web dashboard for the Business Owner/Manager to view incoming orders and assign drivers.
**Requirements Addressed:** REQ-3
**Details:**
- View active orders in real time.
- Ability to see which driver has which job.
- Manual intervention capability to reassign drivers if needed.

## Phase 4: Driver App & Auto-Assignment
**Goal:** Build a mobile-optimized Next.js route wrapped in Capacitor for Delivery Drivers.
**Requirements Addressed:** REQ-4 (REQ-4.1–REQ-4.8)
**Plans:** 3 plans
**Details:**
- One-screen minimal design.
- Shows what to deliver, where to go, and customer contact.
- Offline support (syncing when signal returns).
- Auto-assignment logic (simple round-robin or active delivery count based).
- Driver timeout handling (Owner intervention).

Plans:
- [ ] 04-01-PLAN.md — Auto-assignment RPC (advisory-locked, fewest-active-orders) + delivery idempotency fix [wave 1]
- [ ] 04-02-PLAN.md — Capacitor shell (server.url) + offline Preferences queue + native JWT persistence + gated native build [wave 1]
- [ ] 04-03-PLAN.md — /driver mobile UI (PIN login, one-screen deliveries, offline Mark actions, Realtime) + owner-intervention dashboard [wave 2]

## Phase 5: Notifications & Polishing
**Goal:** End-to-end customer notifications and final deployment polish.
**Requirements Addressed:** REQ-5
**Details:**
- Send payment wallet links via WhatsApp.
- Notify customers when order is out for delivery.

### Phase 6: End-to-End Product CSV Import with Metadata Mapping and Validation

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 5
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 6 to break down)

### Phase 7: LangGraph Agent Catalog Search Diagnostic and Tool Calling Fix

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 6
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 7 to break down)

### Phase 8: WhatsApp Message Formatting LangGraph Node

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 7
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 8 to break down)

## Phase 9: Ranked Offer Cascade for Driver Assignment
**Goal:** Implement sequential driver offer cascade with time-bound acceptance windows, automated timeouts/declines, round-2 retries, and dashboard escalation (`needs_attention`).
**Requirements Addressed:** REQ-4.6, REQ-4.7
**Plans:** 1 plan
**Details:**
- `order_offers` table for state tracking & idempotency
- `offer_next_driver` & `resolve_offer` PostgreSQL RPC functions
- `needs_attention` status & escalation reason tracking
- Driver app accept/decline API & owner manual override superseding
- Outbound WhatsApp notifications gated until genuine driver acceptance

