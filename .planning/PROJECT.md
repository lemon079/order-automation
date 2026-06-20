# PROJECT.md — WhatsApp Order Automation Platform

## What This Is

A multi-tenant SaaS platform that automates the WhatsApp order-taking workflow for small businesses (cloud kitchens, pharmacies, grocery stores). Customers send free-form WhatsApp messages; a LangGraph AI agent extracts the order, a dashboard shows it live to the business owner, and the best available driver is auto-assigned and notified.

**Core value:** Replace the human receptionist with AI, eliminating missed orders, lost records, and manual driver coordination — at ~$0.01–0.02 per order.

## Context

**Existing codebase (brownfield):**
- TypeScript/Next.js 15 monorepo (Turborepo)
- Auth: ✅ Working (Supabase email/password + magic link)
- WhatsApp webhook: ✅ Working (receives messages, runs AI, saves drafts)
- LangGraph: ✅ Working but incomplete (extract + validate only; missing save/assign/confirm nodes)
- Dashboard UI: ✅ Skeleton exists (`/org/[orgId]/dashboard`, orders, drivers, drafts pages)
- Driver App: ✅ Expo app skeleton (auth + protected screens)
- Database: ⚠️ Partial (`orders` + `order_drafts` tables; missing `drivers`, `customers`, `businesses`, `assignments`)
- Real-time: ❌ Not implemented

**Key architecture decisions (already committed to):**
- Language: TypeScript/Next.js (not Python/FastAPI as originally planned)
- LLM: Currently Gemini — **needs decision: stay Gemini or switch to Claude**
- DB: Supabase (managed Postgres + Auth + Realtime)
- Conversation state: Will migrate to LangGraph checkpointer (currently manual DB)

## Tech Stack

| Layer | Choice |
|-------|--------|
| Monorepo | Turborepo + npm workspaces |
| Web app | Next.js 15 (App Router) + TypeScript |
| Styling | Tailwind CSS v4 + Shadcn UI |
| Mobile app | Expo (React Native) |
| AI agent | LangGraph JS SDK |
| LLM | TBD: Gemini (current) or Claude Sonnet (product plan) |
| Database | Supabase Postgres |
| Auth | Supabase Auth |
| Real-time | Supabase Realtime (planned) |
| WhatsApp | Twilio WhatsApp Sandbox |
| Hosting | Vercel (frontend) + Supabase (DB) |

## User Personas

- **Business Owner / Manager** — Checks dashboard on tablet/desktop. Sees all active orders, manages drivers.
- **Delivery Driver** — Works from mobile phone (Expo app). Views assignments, marks delivered.
- **End Customer** — Uses WhatsApp as-is. Gets confirmation messages back. Installs nothing.

## Requirements

### Validated (Already Working)
- ✓ User authentication (email/password + magic link) — existing
- ✓ WhatsApp webhook receives messages and parses them — existing
- ✓ AI extracts order fields from WhatsApp messages — existing
- ✓ AI validates extracted data and identifies missing fields — existing
- ✓ Clarification questions sent back via WhatsApp when fields are missing — existing
- ✓ Multi-tenant org structure (`/org/[orgId]/`) — existing
- ✓ Order drafts saved for human review — existing
- ✓ Dashboard pages exist (orders, drivers, drafts, customers) — skeleton exists

### Active (Must Build)

**Foundation (DB + Security)**
- [ ] Full database schema: `businesses`, `customers`, `drivers`, `assignments` tables
- [ ] Twilio webhook signature validation (security critical)
- [ ] Organization linked to business (twilio number, business type)

**LangGraph Agent (Complete the Loop)**
- [ ] Switch to LangGraph MemorySaver checkpointer with `thread_id = {orgId}:{phone}`
- [ ] Implement `save_to_db` node — persist order to DB, notify dashboard
- [ ] Implement `assign_driver` node — fewest active orders algorithm
- [ ] Implement `send_confirmation` node — WhatsApp confirmation to customer
- [ ] Driver "DONE {id}" reply handling → mark delivered → notify customer
- [ ] Max messages guard (reset after 20 messages per thread)

**Driver Management**
- [ ] Driver CRUD (add/remove/toggle active) via dashboard
- [ ] Driver WhatsApp notification on assignment
- [ ] Driver mobile app: view assigned orders, mark picked up / delivered
- [ ] Driver PIN login (4-digit)

**Live Dashboard**
- [ ] Kanban board: Pending → Assigned → In Transit → Delivered columns
- [ ] Supabase Realtime subscriptions (order:new, status changes, driver updates)
- [ ] Order detail slide-in panel
- [ ] Manual driver reassignment from dashboard

**Multi-Business Tenancy**
- [ ] Business onboarding flow (name, type, Twilio number)
- [ ] `business_id` FK on all order/driver tables
- [ ] LangGraph `thread_id = {business_id}:{phone}` isolation

**Real-time Layer**
- [ ] Supabase Realtime on `orders`, `drivers` tables
- [ ] Dashboard auto-updates without page refresh
- [ ] Driver app real-time push for new assignments

### Phase 2 Features (Deferred)
- [ ] LangGraph PostgresSaver checkpointer (replaces MemorySaver)
- [ ] WhatsApp Voice call intake (Twilio Voice → Whisper → LangGraph)
- [ ] Order history with search + CSV export
- [ ] Customer order tracking link (public status page)
- [ ] JWT-based auth for owners + driver OTP
- [ ] Daily revenue summary

### Out of Scope (Permanently)
- Payment processing (cash-on-delivery or separate link)
- Route optimisation (Google Maps link is sufficient)
- In-app chat between driver and customer
- Python/FastAPI backend (committed to TS/Next.js)
- Native iOS/Android apps (Expo web app is sufficient for Phase 1)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| TypeScript/Next.js (not Python/FastAPI) | Team familiarity; existing codebase committed | ✓ Accepted |
| Supabase Realtime (not custom WebSocket) | Simpler, no extra server; in TODO.md | — Pending |
| Gemini vs Claude for LLM | Claude specified in product plan for tool-use accuracy; Gemini already integrated | — Needs decision |
| Expo for driver app (not mobile web) | Phase 3 of product plan; already scaffolded | ✓ Accepted |
| LangGraph JS SDK (not Python) | Committed to by language choice | ✓ Accepted |

## Open Questions

1. **LLM choice:** Switch to Claude (Anthropic) as product plan specifies, or stay with Gemini? Affects tool-use reliability and Urdu/Arabic language handling.
2. **Supabase Edge Function for webhook:** Move Twilio webhook out of Next.js to avoid blocking? (Noted in TODO.md)
3. **Business onboarding:** Self-serve or manual seed in DB for MVP?

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition:**
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions

**After each milestone:**
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?

---
*Last updated: June 2026 after initialization*
*Stack: TypeScript · Next.js 15 · LangGraph JS · Supabase · Expo · Twilio*
*Status: MVP in progress — auth + webhook + AI extraction working; driver loop + real-time pending*
