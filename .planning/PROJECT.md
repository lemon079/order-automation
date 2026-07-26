# WhatsApp Order Automation Platform

## What This Is

An end-to-end automated system replacing manual WhatsApp order-taking for small businesses (cloud kitchens, pharmacies, grocery stores). A LangGraph AI agent converses with the customer via WhatsApp, extracts order details, and instantly posts them to a live business dashboard while auto-assigning a delivery driver via a Capacitor-based mobile app.

## Core Value

Frictionless, zero-habit-change ordering for end customers via WhatsApp, instantly synced to an actionable owner dashboard and driver app.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. -->

- ✓ Monorepo structure with Next.js web application
- ✓ LangGraph agent logic integrated with Gemini 2.5 Flash
- ✓ Supabase integration for database and authentication
- ✓ Twilio webhook boilerplate

### Active

<!-- Current scope. Building toward these. -->

- [ ] Agent successfully extracts customer name, items, quantities, and address from unstructured WhatsApp text.
- [ ] Agent references a product catalog to confirm stock availability (syncs from POS/Spreadsheet + Dashboard CRUD).
- [ ] AI natively handles payment info sharing (COD or digital wallet links).
- [ ] Live real-time dashboard updates via WebSockets when new orders arrive.
- [ ] Driver auto-assignment algorithm based strictly on "fewest active orders".
- [ ] Driver app built as a Next.js route wrapped in Capacitor, including offline sync caching for "Mark Delivered" actions.
- [ ] Automated SMS/WhatsApp notifications sent to customers upon dispatch.

### Out of Scope

<!-- Explicit boundaries. Includes reasoning to prevent re-adding. -->

- [Voice Call Intake] — Postponed to a later phase (TBD). Currently focusing purely on textual/WhatsApp workflow stability.
- [Complex routing algorithms] — Driver assignment is strictly based on order count, not geolocation/distance algorithms, to keep it simple.

## Context

- **Users:** Business Owner/Manager (Dashboard), Delivery Driver (Mobile App), End Customer (WhatsApp).
- **Target Audience:** Small operations currently bottlenecked by manual WhatsApp typing (Pharmacies, Grocery, Florists).
- **Codebase:** Existing brownfield codebase uses Turborepo, Next.js 16, Expo (for old driver app), Supabase, Twilio.
- **Problem solved:** Eliminates missed orders, lack of order history/dispute tracking, and manual driver coordination.

## Constraints

- **Tech Stack**: Must use Capacitor for the driver app (wrapping a Next.js route) to replace the existing Expo implementation.
- **Tech Stack**: Must use Gemini 2.5 Flash for LLM capabilities.
- **UX**: "Minimal tech-savviness assumed" for drivers. "No new habits" for customers.

## Key Decisions

<!-- Decisions that constrain future work. Add throughout project lifecycle. -->

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Use Capacitor for Driver App | Unifies the frontend architecture inside Next.js routes, easier offline caching for Next.js. | — Pending |
| Active-order-based Assignment | "Keep it simple" philosophy over complex geolocation routing. | — Pending |
| Catalog sync from POS/Spreadsheet | Small businesses already have inventory systems; we must fit into their workflow. | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-07-17 after Production Readiness Phase A*
