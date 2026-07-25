# TODO

_Last updated: 2026-07-25_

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

5. **Live WhatsApp, Driver App & Geolocation (2026-07-25)**
   - **Twilio live end-to-end** — inbound webhook validated against the correct account, outbound replies working. Diagnosed and fixed a two-account credential mismatch (the code was pointed at a dead account); active creds now target the account that owns the WhatsApp Sandbox.
   - **Webhook business resolution done** — `/api/v1/webhook/whatsapp` resolves the tenant by Twilio's `To` number (no hardcoded UUID, no default fallback).
   - **Driver app** (`apps/driver`) — deliveries list, order detail, and auth built and modularized.
   - **Verified geolocation pipeline** for delivery addresses; single-join PostgREST optimization for order-detail APIs.
   - **Server-side phone validation** — `apps/web/src/lib/phone.ts` normalizes to E.164 (Pakistan-aware) and is enforced in onboarding, business settings (JazzCash + WhatsApp), and driver creation.
   - **Per-business phone OTP (Twilio Verify)** — onboarding verifies the business number with Twilio Verify before the business is written (`phone_verified` column, `lib/twilio-verify.ts`, `actions/verification.ts`). Verification is per-business (decoupled from auth identity), gated server-side in `createOrganization` on a single-use code. Dev bypass via `SKIP_PHONE_VERIFICATION`. _(Driver-number OTP still pending.)_
   - **Google OAuth login** — "Continue with Google" on the sign-in page (`supabase.auth.signInWithOAuth`); `/callback` already exchanges the code and routes to onboarding/dashboard. _(Requires enabling the Google provider in the Supabase dashboard.)_
   - **Tests** — `scratch/test-phone.mjs`, `scratch/test-onboarding-db.mjs`, `scratch/test-twilio-verify.mjs`.
   - **Agent Business Context refactor (Phase 1)** — business data no longer lives in conversation state. A single `loadBusinessProfile()` (`lib/agent/business-context.ts`) is the source of truth, loaded fresh each model invocation (with a 5s in-memory memo to coalesce redundant reads) and injected into the prompt; removed the persisted `business_context` channel, the `initializeContext` node, and the `fetch_business_context` tool. See `docs/agent-business-context-plan.md`.
   - **Phase 2b — vector RAG for knowledge** — `gemini-embedding-001` (768-dim) embeddings, a `business_knowledge.embedding` pgvector column + HNSW index, a `match_business_knowledge` RPC, embed-on-save in `upsertBusinessKnowledge`, and `retrieveKnowledge` doing semantic search with keyword fallback. Interface unchanged (tool/prompt/UI untouched). Backfill: `scratch/backfill-knowledge-embeddings.mjs`; proof: `scratch/test-knowledge-vectors.mjs`.
   - **`search_catalog` DB-side filtering** — added a generated `products.search_text` (name + aliases) + trigram GIN index; the tool now filters in the DB (matches any word) instead of loading the whole catalog per lookup.
   - **Security & performance audit** — full read-only audit + fixes (`docs/audit-2026-07-25.md`): fixed the `order_offers` `USING(TRUE)` RLS hole, agent tools trusting a model-supplied `business_id`, `POST /api/orders` trusting a client `business_id`, unauthenticated `process-calls`, driver `pin_hash` leaking to clients, webhook `.or()` injection, driver-login brute-force (throttle), leaked error messages, and added the missing `orders(business_id, created_at)` / `(business_id, status)` indexes. Remaining perf items (N+1 in `create_draft_order`, dashboard realtime refetch) documented as deferred.
   - **Google Maps removed (for now)** — the order-form `LocationPicker` is a plain address input; delivery location comes from the customer's shared WhatsApp pin. Agent geocoding was already gated off by the empty `GOOGLE_MAPS_API_KEY`; driver map-navigation links are kept. Removed the now-dead `geocodeAddressAction`.
   - **Business Knowledge (Phase 2a)** — owner-curated FAQs/policies in a chunked `business_knowledge` table (RLS + grant), a swappable `retrieveKnowledge()` (keyword now, vector-RAG later behind the same interface), an on-demand `search_business_knowledge` tool, prompt guidance to use it, and a Settings UI (add/edit/delete, scrollable list). Prompt also strengthened: must-ask COD/JazzCash, graceful decline of unsupported methods, recap-on-demand.
   - **Business support numbers + agent escalation** — owners set up to 2 plain support numbers (+ a "reachable on WhatsApp" toggle) in Settings (`businesses.support_phones`, `support_whatsapp_enabled`). The WhatsApp ordering agent shares them on order completion and, when a customer is stuck/frustrated, empathetically escalates via a new `escalate_to_support` tool → files a `support_requests` row (and flags any active order `needs_attention`); owners work these off a new **Support** page. Falls back to "we'll get back to you in a minute!" when no numbers are set. The old WhatsApp-number field was removed from Settings.
   - **Playwright E2E suite** — full-flow coverage in `apps/web/tests/` (auth, onboarding+OTP, navigation, orders/dashboard, products, drivers, settings, driver app, realtime integration); flow inventory in `docs/e2e-flows.md`. Caught + fixed two real bugs: the `api/orders/[id]` 500 (invalid `businesses→organization_members` PostgREST embed) and products not appearing until reload (stale `useState`).

---

## 🧭 Happy-Path Audit (order → deliver)

| #   | Step                                         | Status       | Reality                                                                                                                                                         |
| --- | -------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a  | Twilio receives order message                | ✅ Done      | `/api/v1/webhook/whatsapp` (canonical agent) + legacy `/api/twilio/whatsapp`                                                                                    |
| 1b  | Validate info + check product in DB          | 🟡 Partial   | `check_inventory` queries `products`; LLM asks for name/address. Phone **format** validation done server-side (`lib/phone.ts`); **ownership/OTP** still pending |
| 1c  | Send error message (no stock / wrong info)   | ✅ Done      | Agent replies via Twilio outbound                                                                                                                               |
| 1d  | Order appears on app                         | ✅ Done      | `finalize_order` inserts order (`pending`) → org dashboard Kanban                                                                                               |
| 2   | Order assigned to a driver                   | 🟡 Partial   | **Manual** assign works. **Auto-assign NOT built** (Phase 4 `04-01`)                                                                                            |
| 3   | Driver sees order / dropoff / customer       | 🟡 Partial   | **APIs done**; **driver app UI does NOT exist** (`app/driver/` not built — Phase 4 `04-03`)                                                                     |
| 4   | Driver opens Google Maps                     | ❌ Remaining | Part of the unbuilt driver UI                                                                                                                                   |
| 5   | Driver "Delivered" → in_transit → delivered  | 🟡 Partial   | **API done** (PATCH + assignment stamp + customer WhatsApp); UI button not built. `DONE {order#}` WhatsApp fallback works                                       |
| 💰  | Payment: COD / JazzCash number on driver app | 🟡 Partial   | Columns + settings + API **done**; `payment_method` never set (defaults `cod`); driver screen to display it not built                                           |

### 🚩 Remaining blockers (updated 2026-07-25)

1. ~~Driver app UI is unbuilt~~ ✅ **Done** — `apps/driver` has the deliveries list, order detail, and auth; JazzCash display wired to the driver order API.
2. ~~Auto-assignment not built~~ ✅ **Done** — `assign_least_loaded_driver` RPC exists and `create_draft_order` calls it on finalize.
3. ~~Webhook hardcodes `business_id`~~ ✅ **Done** — `/api/v1/webhook/whatsapp` resolves the business by the Twilio `To` number (no default fallback; unknown numbers are rejected).
4. ~~Twilio not configured~~ ✅ **Done** — live end-to-end. Fixed a two-account credential mismatch; active creds point at the account that owns the WhatsApp Sandbox, signature validation passes, outbound replies work.
5. ✅ **Dynamic products by business type** (restaurant/pharmacy metadata columns + form + CSV import) built & tested; restaurant order flow verified end-to-end via the agent simulator (fixed a `create_draft_order` price-schema bug found during testing).

---

## ⏳ Remaining Work

1. ~~**Agent: Roman Urdu support**~~ ✅ **Done (Gemini path)** — the prompt now mirrors the customer's language, translates item terms to English before `search_catalog` (so "murgh biryani" finds _Chicken Biryani_), keeps catalog names in English, maps Urdu number words ("teen" → 3), recognises Roman-Urdu affirmations (and treats a bare "acha" as an acknowledgement, **not** a confirmation), and queries the knowledge base in English. `create_draft_order` now also resolves items against `products.search_text` (name + aliases), so an item named in Roman Urdu no longer aborts the order. Eval harness: `scratch/test-roman-urdu.mjs` (14 prompt checks + `--live` single-turn probes) — **100% on Gemini** (7/7 language mirroring, 7/7 tool selection, 2/2 English tool queries).
   **Caveats:** (a) the same corpus on the local Ollama model replies in English — Roman Urdu currently depends on the Gemini path; (b) the escalation case is excluded by default (`--no-escalate`) because it writes a `support_requests` row; (c) multi-turn flows (full order → confirmation → `create_draft_order`) are not yet covered by the harness.

1b. **Gemini model id is now `GEMINI_MODEL`-overridable** — newer Google API keys are refused `gemini-3.6-flash` ("no longer available to new users"), which silently breaks the whole Gemini path. `llm.ts` still defaults to `gemini-3.6-flash`; set `GEMINI_MODEL=gemini-flash-latest` (verified working) in `.env.local`, and decide whether that should become the committed default — the FYP report documents Gemini 2.5 Flash throughout.

2. **Phone ownership verification (OTP)** — ✅ **Business phone done** — per-business Twilio Verify OTP, gated in `createOrganization` (`docs/onboarding.md`). **Remaining:** (a) create a Twilio Verify Service + set `TWILIO_VERIFY_SERVICE_SID` and turn off `SKIP_PHONE_VERIFICATION` to send real codes; (b) enable the **Google** provider in the Supabase dashboard; (c) apply the same OTP step to **driver** numbers (still format-validated only); (d) optional: switch the Verify channel from SMS to WhatsApp.

3. **Phase 4 leftovers** (`apps/driver` core is built)
   - Offline-first "Mark Delivered" queue (sync on reconnect).

4. **Phase 5: Notifications & Polishing**
   - WhatsApp/SMS pings (out for delivery / arrived).
   - Payment: agent sets `payment_method`; optionally mark `payment_status` paid; COD/JazzCash instructions.

5. **Phase 13: Voice Call Intake** — Twilio Voice + Whisper → LangGraph agent.

6. **Production Readiness (Phase B) — Testing**
   - Setup Vitest, React Testing Library, and Playwright.
   - Write unit/integration tests for: `OrderDetailsModal`, `KanbanBoard`, Driver App components, Backend Server Actions.
   - Write E2E tests for Admin and Driver workflows.
