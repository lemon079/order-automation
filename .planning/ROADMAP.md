# Roadmap: WhatsApp Order Automation Platform

## Overview

The journey from a manual WhatsApp chat bottleneck to a fully automated order processing system. This project scales across 5 coarse phases: establishing the core webhook foundation, building the LangGraph AI extractor, creating the real-time business dashboard, deploying the Capacitor-wrapped driver app with auto-assignment, and finally tying it all together with customer and driver notifications.

## Phases

- [ ] **Phase 1: Foundation & Webhook Setup** - Base Twilio webhook, database schema, and LangGraph entry point.
- [ ] **Phase 2: LangGraph Core & Inventory Validation** - AI parses text, clarifies missing details, checks inventory, and provides payment info.
- [ ] **Phase 3: Live Business Dashboard** - Real-time WebSocket dashboard for incoming orders and catalog CRUD.
- [ ] **Phase 4: Driver App & Auto-Assignment** - Capacitor driver app with offline capabilities and active-order-based assignment logic.
- [ ] **Phase 5: Notification Orchestration** - WhatsApp and WebSocket notifications for customers and drivers across the delivery lifecycle.

## Phase Details

### Phase 1: Foundation & Webhook Setup
**Goal**: Set up Next.js routes, Twilio webhook integration, Postgres DB schema, and a basic LangGraph entry point.
**Depends on**: Nothing (first phase)
**Requirements**: [INTK-01, ORCH-02]
**Success Criteria** (what must be TRUE):
  1. Sending a WhatsApp message triggers the webhook and receives a generic echo response.
  2. The incoming message payload is immediately saved to the Postgres database.
**Plans**: TBD

Plans:
- [ ] 01-01: TBD (run /gsd-plan-phase 1 to break down)

### Phase 2: LangGraph Core & Inventory Validation
**Goal**: The LangGraph agent parses the order (name, items, quantity, address), clarifies missing details, verifies against POS/Spreadsheet catalog, and handles payment details.
**Depends on**: Phase 1
**Requirements**: [INTK-02, INTK-03, INTK-04, INTK-05]
**Success Criteria** (what must be TRUE):
  1. Complex unstructured messages are cleanly parsed into structured DB records.
  2. The AI asks for clarification if an address is missing.
  3. Items requested are validated against inventory in real-time.
**Plans**: TBD

Plans:
- [ ] 02-01: TBD (run /gsd-plan-phase 2 to break down)

### Phase 3: Live Business Dashboard
**Goal**: Websocket implementation for owner dashboard with live active orders and catalog CRUD interface.
**Depends on**: Phase 2
**Requirements**: [DASH-01, DASH-04]
**Success Criteria** (what must be TRUE):
  1. The business dashboard updates automatically when a new order is saved (no refresh needed).
  2. Business owners can add or remove products from the catalog UI.
**Plans**: TBD

Plans:
- [ ] 03-01: TBD (run /gsd-plan-phase 3 to break down)

### Phase 4: Driver App & Auto-Assignment
**Goal**: Create Capacitor driver app, auto-assign strictly on order count, driver offline caching for Delivery actions, and manual dashboard overrides.
**Depends on**: Phase 3
**Requirements**: [DRIV-01, DRIV-03, DRIV-04, ORCH-01, DASH-02, DASH-03]
**Success Criteria** (what must be TRUE):
  1. A new order automatically assigns to the driver with the fewest active jobs.
  2. The driver app displays order details and a Google Maps link in a single-screen UX.
  3. Drivers can tap "Mark Delivered" while offline, and it syncs upon reconnection.
  4. Owners can see driver loads and manually reassign on the dashboard.
**Plans**: TBD

Plans:
- [ ] 04-01: TBD (run /gsd-plan-phase 4 to break down)

### Phase 5: Notification Orchestration
**Goal**: Send WhatsApp confirmations upon intake, dispatch, and delivery. Push notifications via Websocket + Whatsapp for drivers.
**Depends on**: Phase 4
**Requirements**: [ORCH-03, ORCH-04, ORCH-05, DRIV-02]
**Success Criteria** (what must be TRUE):
  1. Customer gets a WhatsApp confirmation immediately upon placing an order.
  2. Customer is notified via WhatsApp when the driver is dispatched and when delivered.
  3. Drivers receive assignment notifications via WhatsApp fallback if app is closed.
**Plans**: TBD

Plans:
- [ ] 05-01: TBD (run /gsd-plan-phase 5 to break down)

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Webhook Setup | 0/1 | Not started | - |
| 2. LangGraph Core & Inventory Validation | 0/1 | Not started | - |
| 3. Live Business Dashboard | 0/1 | Not started | - |
| 4. Driver App & Auto-Assignment | 0/1 | Not started | - |
| 5. Notification Orchestration | 0/1 | Not started | - |
