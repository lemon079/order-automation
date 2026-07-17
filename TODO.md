# TODO

_Last updated: 2026-07-17_

## ✅ Completed Work

1. **Phase 1: Foundation**
   - Webhook foundation setup; Supabase schema via migrations; monorepo + Next.js structure.

2. **Phase 2: LangGraph Agent & Inventory**
   - Tool-calling agent in `apps/web/src/lib/agent` using **Gemini 2.5 Flash** (`@langchain/google-genai`).
   - AgentState, nodes, conditional routing; PostgresSaver persistence (lazy-init).
   - Supabase inventory tools (`check_inventory`, `finalize_order`).

3. **Phase 3: Live Business Dashboard & Org Management**
   - **Org-based** real-time Kanban dashboard (`/org/[orgId]/dashboard`) — driver sidebar, order detail sheet, manual reassignment, Supabase Realtime.
   - **Products Management** (`/org/[orgId]/products`) — CRUD functionality for inventory.
   - **Orders Management** (`/org/[orgId]/orders`) — Responsive grid layout with date filtering, and a native-feeling responsive Order Details modal (Shadcn Dialog on desktop, Drawer on mobile).
   - **Modular Settings** (`/org/[orgId]/settings`) — Profile, Business, Security, and Danger Zone settings fully typed and separated.

4. **Production Readiness (Phase A) & UI Polish (2026-07-17)**
   - Added SEO/Metadata tailored for Web Admin and Driver Apps (`layout.tsx`).
   - Replaced default favicon with dynamic `next/og` ImageResponse icons (Package for Web, Truck for Driver).
   - Generated `manifest.ts` PWA files for both apps.
   - Fixed all 14 linting errors and 25 warnings in `@repo/web` (`any` types, unused vars, React Compiler issues).
   - Standardized smooth layout shifting and animations using `framer-motion` globally (`template.tsx`, `SmartDiv`).
   - Improved responsive layout and visual polish on `OrderDetailsModal` and `order-form-client.tsx`.
   - Updated `manage-orders.mjs` script and documented it in `manage-orders-guide.md`.
   - Fixed the Next.js build (lazy agent Supabase/Twilio/Postgres clients).
   - Aligned UI with the DB schema (removed `customer_email`, made `pickup_address` optional).
   - Fixed middleware: `/api/health` + `/api/v1/webhook` are public; auth pages resolve org directly.
   - **Payment (simple): COD / JazzCash** — migration applied (`orders.payment_method`, `orders.payment_status`, `businesses.jazzcash_number` + businesses UPDATE RLS); JazzCash number editable in Settings; driver order-detail API returns it.
   - Fixed monorepo `type-check` and `lint` pipeline (ESLint 9 compatibility).

---

## 🧭 Happy-Path Audit (order → deliver)

| #   | Step                                         | Status       | Reality                                                                                                                   |
| --- | -------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 1a  | Twilio receives order message                | ✅ Done      | `/api/v1/webhook/whatsapp` (canonical agent) + legacy `/api/twilio/whatsapp`                                              |
| 1b  | Validate info + check product in DB          | 🟡 Partial   | `check_inventory` queries `products`; LLM asks for name/address. No hard phone/format validation                          |
| 1c  | Send error message (no stock / wrong info)   | ✅ Done      | Agent replies via Twilio outbound                                                                                         |
| 1d  | Order appears on app                         | ✅ Done      | `finalize_order` inserts order (`pending`) → org dashboard Kanban                                                         |
| 2   | Order assigned to a driver                   | 🟡 Partial   | **Manual** assign works. **Auto-assign NOT built** (Phase 4 `04-01`)                                                      |
| 3   | Driver sees order / dropoff / customer       | 🟡 Partial   | **APIs done**; **driver app UI does NOT exist** (`app/driver/` not built — Phase 4 `04-03`)                               |
| 4   | Driver opens Google Maps                     | ❌ Remaining | Part of the unbuilt driver UI                                                                                             |
| 5   | Driver "Delivered" → in_transit → delivered  | 🟡 Partial   | **API done** (PATCH + assignment stamp + customer WhatsApp); UI button not built. `DONE {order#}` WhatsApp fallback works |
| 💰  | Payment: COD / JazzCash number on driver app | 🟡 Partial   | Columns + settings + API **done**; `payment_method` never set (defaults `cod`); driver screen to display it not built     |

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

5. **Production Readiness (Phase B) — Testing**
   - Setup Vitest, React Testing Library, and Playwright.
   - Write unit/integration tests for: `OrderDetailsModal`, `KanbanBoard`, Driver App components, Backend Server Actions.
   - Write E2E tests for Admin and Driver workflows.
