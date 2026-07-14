# TODO

_Last updated: 2026-07-14_

## ✅ Completed Work

1. **Phase 1: Foundation**
   - Webhook foundation setup; Supabase schema via migrations; monorepo + Next.js structure.

2. **Phase 2: LangGraph Agent & Inventory**
   - Tool-calling agent in `apps/web/src/lib/agent` using **Gemini 2.5 Flash** (`@langchain/google-genai`).
   - AgentState, nodes, conditional routing; PostgresSaver persistence (lazy-init).
   - Supabase inventory tools (`check_inventory`, `finalize_order`).

3. **Phase 3: Live Business Dashboard**
   - **Org-based** real-time Kanban dashboard (`/org/[orgId]/dashboard`) — driver sidebar, order detail sheet, manual reassignment, Supabase Realtime.
   - _(The earlier flat `/dashboard` + `/dashboard/catalog` were removed on 2026-07-14; org-based is the retained UI. Product-catalog CRUD is no longer present — re-add under org routes if needed.)_

4. **Session hardening (2026-07-14)**
   - Fixed the Next.js build (lazy agent Supabase/Twilio/Postgres clients; removed `/dashboard` route entirely).
   - Aligned UI with the DB schema (removed phantom `Order` columns, `delivery_address`→`dropoff_address`, `OrderDraft` status enum, authenticated browser client).
   - Fixed middleware: `/api/health` + `/api/v1/webhook` are public; auth pages resolve org directly.
   - **Payment (simple): COD / JazzCash** — migration applied (`orders.payment_method`, `orders.payment_status`, `businesses.jazzcash_number` + businesses UPDATE RLS); JazzCash number editable in Settings; driver order-detail API returns it.

---

## 🧭 Happy-Path Audit (order → deliver)

| # | Step | Status | Reality |
|---|------|--------|---------|
| 1a | Twilio receives order message | ✅ Done | `/api/v1/webhook/whatsapp` (canonical agent) + legacy `/api/twilio/whatsapp` |
| 1b | Validate info + check product in DB | 🟡 Partial | `check_inventory` queries `products`; LLM asks for name/address. No hard phone/format validation |
| 1c | Send error message (no stock / wrong info) | ✅ Done | Agent replies via Twilio outbound |
| 1d | Order appears on app | ✅ Done | `finalize_order` inserts order (`pending`) → org dashboard Kanban |
| 2 | Order assigned to a driver | 🟡 Partial | **Manual** assign works. **Auto-assign NOT built** (Phase 4 `04-01`) |
| 3 | Driver sees order / dropoff / customer | 🟡 Partial | **APIs done**; **driver app UI does NOT exist** (`app/driver/` not built — Phase 4 `04-03`) |
| 4 | Driver opens Google Maps | ❌ Remaining | Part of the unbuilt driver UI |
| 5 | Driver "Delivered" → in_transit → delivered | 🟡 Partial | **API done** (PATCH + assignment stamp + customer WhatsApp); UI button not built. `DONE {order#}` WhatsApp fallback works |
| 💰 | Payment: COD / JazzCash number on driver app | 🟡 Partial | Columns + settings + API **done**; `payment_method` never set (defaults `cod`); driver screen to display it not built |

### 🚩 Critical blockers to make the happy path seamless
1. **Driver app UI is unbuilt** — steps 3, 4, 5 and JazzCash display depend on it (Phase 4 `04-02`/`04-03`).
2. **Auto-assignment not built** — orders sit `pending` until an owner assigns (Phase 4 `04-01`).
3. **Webhook hardcodes `business_id`** in `/api/v1/webhook/whatsapp` (line ~24) instead of resolving by Twilio "To" number — breaks intake for any other business.
4. **Two webhooks exist** — confirm which URL Twilio points to (canonical: `/api/v1/webhook/whatsapp`).

---

## ⏳ Remaining Work

1. **Fix webhook business resolution** — look up `businesses` by the inbound Twilio `To` number instead of the hardcoded UUID.

2. **Phase 4: Driver App & Auto-Assignment** (planned, not executed — see `.planning/phases/04-*`)
   - Capacitor-wrapped `/driver` route (one-screen: deliveries, dropoff, customer, Google Maps, tap-to-call).
   - Show the business **JazzCash number** on the driver's order screen (API already returns it).
   - Offline-first "Mark Delivered" queue (sync on reconnect).
   - Auto-assignment RPC (fewest active orders).

3. **Phase 5: Notifications & Polishing**
   - WhatsApp/SMS pings (out for delivery / arrived).
   - Payment: agent sets `payment_method`; optionally mark `payment_status` paid; COD/JazzCash instructions.

4. **Phase 13: Voice Call Intake** — Twilio Voice + Whisper → LangGraph agent.
