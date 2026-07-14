# Requirements: WhatsApp Order Automation Platform

**Defined:** 2026-07-13
**Core Value:** Frictionless, zero-habit-change ordering for end customers via WhatsApp, instantly synced to an actionable owner dashboard and driver app.

## v1 Requirements

### Intake (WhatsApp & AI)

- [ ] **INTK-01**: Receive WhatsApp messages via Twilio Webhook.
- [ ] **INTK-02**: LangGraph agent extracts customer name, items, quantities, and address.
- [ ] **INTK-03**: Agent asks clarifying questions if order details are missing.
- [ ] **INTK-04**: Agent verifies requested items against catalog inventory.
- [ ] **INTK-05**: Agent sends payment details (COD or Digital Wallet links).

### Dashboard (Business Owner)

- [ ] **DASH-01**: Live view of incoming and active orders.
- [ ] **DASH-02**: Live view of drivers and their current loads.
- [ ] **DASH-03**: Owner can manually reassign an order to a different driver.
- [ ] **DASH-04**: CRUD interface for managing the product catalog (in addition to POS sync).

### Driver App (Capacitor)

- [ ] **DRIV-01**: Capacitor-wrapped Next.js web route for driver mobile app.
- [ ] **DRIV-02**: Drivers receive WebSocket & fallback WhatsApp notifications for new assignments.
- [ ] **DRIV-03**: Single-screen UI showing what to deliver, where (Google Maps link), and customer contact.
- [ ] **DRIV-04**: Offline caching for the "Mark Delivered" action with automatic sync on reconnect.

### Orchestration & Notifications

- [ ] **ORCH-01**: Auto-assign driver based on "fewest active orders" metric.
- [ ] **ORCH-02**: Order saved to Postgres database immediately upon intake.
- [ ] **ORCH-03**: Customer receives WhatsApp confirmation upon successful intake.
- [ ] **ORCH-04**: Customer receives WhatsApp notification upon dispatch/driver assignment.
- [ ] **ORCH-05**: Customer receives WhatsApp notification upon delivery completion.

## v2 Requirements

### Intake Expansion

- **INTK-06**: Twilio Voice call intake (Phase 13), transcribing customer audio and interacting via TTS.

## Out of Scope

| Feature                         | Reason                                                                   |
| ------------------------------- | ------------------------------------------------------------------------ |
| Complex routing algorithms      | Focus is strictly on simple load-balancing (order count) to avoid bloat. |
| Custom chat interface           | Customers must use WhatsApp natively to ensure zero habit-change.        |
| Complex multi-screen driver app | Driver UX must be "minimal tech-savviness assumed" (single screen).      |

## Traceability

| Requirement | Phase | Status  |
| ----------- | ----- | ------- |
| INTK-01     | TBD   | Pending |
| INTK-02     | TBD   | Pending |
| INTK-03     | TBD   | Pending |
| INTK-04     | TBD   | Pending |
| INTK-05     | TBD   | Pending |
| DASH-01     | TBD   | Pending |
| DASH-02     | TBD   | Pending |
| DASH-03     | TBD   | Pending |
| DASH-04     | TBD   | Pending |
| DRIV-01     | TBD   | Pending |
| DRIV-02     | TBD   | Pending |
| DRIV-03     | TBD   | Pending |
| DRIV-04     | TBD   | Pending |
| ORCH-01     | TBD   | Pending |
| ORCH-02     | TBD   | Pending |
| ORCH-03     | TBD   | Pending |
| ORCH-04     | TBD   | Pending |
| ORCH-05     | TBD   | Pending |

**Coverage:**

- v1 requirements: 18 total
- Mapped to phases: 0
- Unmapped: 18 ⚠️

---

_Requirements defined: 2026-07-13_
_Last updated: 2026-07-13 after initial definition_
