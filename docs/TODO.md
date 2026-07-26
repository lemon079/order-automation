# TODO

_Last updated: 2026-07-27_

## ✅ Completed Work

0. **Analytics, voice notes, and cleanup (2026-07-27)**
   - **Analytics page** (`/org/[orgId]/business/[businessId]/analytics`) — one `get_business_analytics` RPC aggregates everything in Postgres, so the payload is the same size for a week or a year. Four sections: what happened to each order (including a strict "handled without you" rate), how long each step takes, how drivers are responding, and volume/revenue. Copy is deliberately jargon-free — "Usually" and "On a slow day" rather than median and p90 — because the reader is a shop owner. Plus CSV export of the filtered orders.
   - **Fixed the CSV export**, which never worked: `orders.assigned_driver_id` had **no foreign key**, so PostgREST could not embed the driver and the query failed with `PGRST200`. Every other driver/order reference in the schema was constrained, so this was an oversight — and it also meant an order could name a driver that did not exist. Added the FK (`ON DELETE SET NULL`, 0 orphans) plus an index. A second bug in the same button: the object URL was revoked synchronously after `click()`, which can cancel the download.
   - **Removed the mock customers page** — it rendered four hardcoded US companies with dollar amounts. The `customers` table stays; the agent writes to it on every order.
   - **Fixed the test suite** (`AUDIT.md` H9): `vitest.config.ts` now excludes `**/tests/**`, Playwright's directory. 11 spec files were being collected by vitest and failing on `test.use()`. **105 unit tests now pass, 0 failures.** Added a root `npm test` and a `test` turbo task.
   - Verified WhatsApp location sharing end to end — `scratch/test-location-share.mjs`, 20 assertions covering webhook parsing, trust tiers, navigation links, the stored columns, and a live agent run.
   - Dropped the unused `@supabase/supabase-js` dependency from the driver app, removed three stale docs (`SESSION-SUMMARY.md`, `workflow_testing_guide.md`, `manage-orders-guide.md` — the last documented a script that no longer exists), and corrected `README.md`, which still described the deleted `packages/langgraph` workspace.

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
   - **Security & performance audit** — full read-only audit + fixes (`docs/audit-2026-07-25.md`): fixed the `order_offers` `USING(TRUE)` RLS hole, agent tools trusting a model-supplied `business_id`, `POST /api/orders` trusting a client `business_id`, unauthenticated `process-calls` (endpoint since removed with the voice prototype), driver `pin_hash` leaking to clients, webhook `.or()` injection, driver-login brute-force (throttle), leaked error messages, and added the missing `orders(business_id, created_at)` / `(business_id, status)` indexes. Remaining perf items (N+1 in `create_draft_order`, dashboard realtime refetch) documented as deferred.
   - **Google Maps removed (for now)** — the order-form `LocationPicker` is a plain address input; delivery location comes from the customer's shared WhatsApp pin. Agent geocoding was already gated off by the empty `GOOGLE_MAPS_API_KEY`; driver map-navigation links are kept. Removed the now-dead `geocodeAddressAction`.
   - **Business Knowledge (Phase 2a)** — owner-curated FAQs/policies in a chunked `business_knowledge` table (RLS + grant), a swappable `retrieveKnowledge()` (keyword now, vector-RAG later behind the same interface), an on-demand `search_business_knowledge` tool, prompt guidance to use it, and a Settings UI (add/edit/delete, scrollable list). Prompt also strengthened: must-ask COD/JazzCash, graceful decline of unsupported methods, recap-on-demand.
   - **Business support numbers + agent escalation** — owners set up to 2 plain support numbers (+ a "reachable on WhatsApp" toggle) in Settings (`businesses.support_phones`, `support_whatsapp_enabled`). The WhatsApp ordering agent shares them on order completion and, when a customer is stuck/frustrated, empathetically escalates via a new `escalate_to_support` tool → files a `support_requests` row (and flags any active order `needs_attention`); owners work these off a new **Support** page. Falls back to "we'll get back to you in a minute!" when no numbers are set. The old WhatsApp-number field was removed from Settings.
   - **Playwright E2E suite** — full-flow coverage in `apps/web/tests/` (auth, onboarding+OTP, navigation, orders/dashboard, products, drivers, settings, driver app, realtime integration); flow inventory in `docs/e2e-flows.md`. Caught + fixed two real bugs: the `api/orders/[id]` 500 (invalid `businesses→organization_members` PostgREST embed) and products not appearing until reload (stale `useState`).

6. **Pharmacy product model, schema cleanup & type safety (2026-07-26)**
   - **DRAP-aligned product catalog** — `products` gained `generic_name`, `strength`, `dosage_form`, `pack_size`, `manufacturer`, `drap_reg_no`, `drug_schedule` and a promoted `prescription_required` column, matching the particulars the Drugs (Labelling and Packing) Rules 1986 require on a medicine label. `price` is documented as the MRP (a legal ceiling). `search_text` now folds in `generic_name`, so a customer asking for "paracetamol" finds *Panadol*.
   - **Batch / expiry tracking** — new `product_batches` table (batch number, expiry date, quantity, RLS, FIFO + expiry indexes). `reserve_stock` now consumes **non-expired lots soonest-expiry-first** and returns the batch allocation; `restore_stock` takes that allocation and returns each unit to the lot it came from. A trigger keeps `products.in_stock_quantity` equal to the sum of its batches. Batches are **opt-in per product** — a product with no batches uses the original direct-decrement path, so restaurant/grocery tenants are unaffected (verified end-to-end).
   - **Prescription orders hold for a pharmacist** — `create_draft_order` flags any Rx line, creates the order as `needs_attention` with `escalation_reason = 'prescription_review'`, and **skips the driver-offer cascade** so no rider is dispatched before approval. The board shows a 💊 Prescription Review badge (it previously mislabelled these "All Drivers Declined"). `search_catalog` now surfaces generic name, strength and `[PRESCRIPTION REQUIRED]`.
   - **Batch traceability on orders** — the dispensed lot is recorded on `orders.items[].batches` from both the agent and the manual `POST /api/orders` path (DRAP requires 3-year batch records).
   - **Products actions are business-scoped** — every function in `actions/products.ts` took `orgId` only and resolved "the org's oldest business", so with two businesses a CSV import (and the new-order product picker) silently used the wrong tenant. All now take the routed `businessId`. Same bug class the dashboard fixed earlier.
   - **CSV import validates per row** — price/quantity are sent as raw strings and validated server-side; a bad row is reported (`Row 14 (Panadol): price "abc" is not a number`) and skipped instead of `NaN → null` making Postgres reject the **entire** batch. Names are trimmed; negatives rejected. Logic extracted to `lib/product-import.ts` with 11 unit tests.
   - **Dropped 4 unused tables** — `profiles` (orphaned, no code, no trigger) plus `order_drafts`, `call_transcripts`, `order_items` with the voice prototype (see Remaining Work 5). Removed the dependent code: Drafts page + components, `actions/drafts.ts`, `/api/process-calls`, the whole `packages/langgraph` workspace, nav entry, route constant, `OrderDraft` type and middleware entry.
   - **Postgres enums replace TEXT + CHECK** — `order_status`, `payment_method`, `payment_status`, `escalation_reason`, `location_source`, `offer_response`, `org_member_role`, `support_request_status`, `drug_schedule`. Partial indexes and the driver-count triggers were dropped/rebuilt around the type change. The enums immediately caught three real type holes, including `/api/orders?status=<anything>` which now 400s instead of erroring inside Postgres.
   - **DB types are generated again, not hand-edited** — `supabase gen types` needs Docker or an access token (neither available), and hand-editing had let `restore_stock` keep a stale signature across two migrations. `scratch/generate-db-types.mjs` introspects the live database and rewrites `database.types.ts` (12 tables, 9 enums, 7 RPCs — previously 152, as it was pulling in pgvector/pg_trgm internals). Re-run it after every migration.
   - Migrations: `20260726000000_pharmacy_products_and_batches.sql`, `20260726120000_drop_voice_tables_and_enums.sql`.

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

2. **Phone ownership verification (OTP)** — ✅ **Business phone done** — per-business Twilio Verify OTP, gated in `createOrganization` (`docs/onboarding.md`). **Remaining:** (a) ~~create a Twilio Verify Service + turn off `SKIP_PHONE_VERIFICATION`~~ — **blocked, not pending**: the Verify service exists and is reachable (`scratch/test-twilio-verify.mjs` passes 8/8 in LIVE mode), but **Twilio does not deliver SMS to Pakistan on this account**, so a real code can never arrive. `SKIP_PHONE_VERIFICATION=true` is therefore the working configuration for this project; it is ignored when `NODE_ENV=production`, so it cannot weaken a deployed build. The realistic unblock is switching the Verify channel from SMS to **WhatsApp** (`startBusinessPhoneVerification(phone, 'whatsapp')` already accepts it), which needs an approved authentication template registered with Twilio/Meta — not possible on the sandbox sender; (b) enable the **Google** provider in the Supabase dashboard; (c) ~~apply the same OTP step to **driver** numbers~~ — ✅ **driver PIN reset done (2026-07-26)**: `POST /api/driver/auth/reset-pin/start|confirm` + a Forgot-PIN flow in the driver app, gated on Twilio Verify. Driver *creation* numbers are still format-validated only. **Note:** while `SKIP_PHONE_VERIFICATION=true` any 6-digit code is accepted, so the reset is only as strong as that flag — it fails closed in production, but set `SKIP_PHONE_VERIFICATION=false` before any real pilot; (d) optional: switch the Verify channel from SMS to WhatsApp.

3. **Phase 4 leftovers** (`apps/driver` core is built)
   - Offline-first "Mark Delivered" queue (sync on reconnect).

4. **Phase 5: Notifications & Polishing**
   - WhatsApp/SMS pings (out for delivery / arrived).
   - Payment: agent sets `payment_method`; optionally mark `payment_status` paid; COD/JazzCash instructions.

5. ✅ **Voice notes → text → the ordering agent — COMPLETE (5a + 5b both shipped).** _(Replaced the old "Phase 13: Voice Call Intake". That batch call-intake prototype — `packages/langgraph`, `/api/process-calls`, the Drafts page, and the `call_transcripts` / `order_drafts` / `order_items` tables — was **removed** on 2026-07-26: it produced review drafts on a batch endpoint the live WhatsApp webhook never touched, and nothing ever populated the transcript table, so it was unreachable. Voice was then rebuilt from scratch on the live conversational webhook — no draft table, no batch endpoint.)_

   **5a.** ~~Bug — a voice note gets a confused reply~~ ✅ **Done (2026-07-26)** — the webhook now reads `NumMedia` / `MediaContentType0`. An attachment with no caption and no location is answered with a bilingual "I can't listen to voice notes / open attachments yet, please type your order" instead of reaching the agent as an empty message. A **captioned** photo still flows through normally (the caption is a real order), and text/location messages are never intercepted. Covered by `src/app/api/v1/webhook/whatsapp/__tests__/inbound-media.test.ts` (9 cases).

   **5b.** ~~Feature — actually accept voice notes~~ ✅ **Done (2026-07-27)** — `apps/web/src/lib/agent/transcribe.ts`.
   `voice note → download from Twilio (Basic auth) → Gemini STT → transcript → the same LangGraph agent`.
   A spoken order now reaches the agent through exactly the same path as a typed one.
   - **Transcribe-then-text, not multimodal** — audio never enters the LangGraph checkpoint, the Ollama fallback keeps working, and the transcript stays readable for audit.
   - **Gemini for STT** (`GOOGLE_API_KEY` already existed; it accepts `audio/ogg`, which is what WhatsApp sends). No new vendor.
   - **Roman Urdu in Latin script**, so it does not fight the Roman-Urdu prompt work.
   - The Twilio media URL is fetched server-side only, and the host is checked against `*.twilio.com` before the Basic auth header is attached — otherwise a forged webhook would turn this into an SSRF that also leaks the token.
   - Audio is capped at 8 MB with download/transcribe timeouts, so a huge or hanging fetch cannot pin the webhook's background task open.

   ⚠️ **The important finding: speech-to-text fabricates, and no prompt fixes it.**
   Tested against two seconds of pure silence, the model returned a *different invented order every time* — "Bhai ek Panadol drop send kar dein H-40 sector H-13/2 Islamabad", "Ye lo", "standard method" — and returned the `[NO_SPEECH]` sentinel it was instructed to use **0 times out of 5**. An early prompt containing the example `"do panadol chahiye"` made it worse: the example primed the model to invent *pharmacy* orders specifically. That example has been removed.

   Because the model cannot be trusted to refuse, the guarantee is placed downstream instead:
   - The transcript is handed to the agent **marked as a voice note**, never as if the customer typed it.
   - Prompt Rule 5 requires the agent to read back what it heard and get a clear yes **before** searching the catalog or recording anything. A bare "acha" does not count (same carve-out as Rule 4).
   - Obvious junk is dropped before it ever reaches the agent: `[NO_SPEECH]`, literal "undefined"/"null", and anything under 4 characters.
   - If transcription fails, the customer is asked to type — an unusable transcript must never become a guessed order. For a pharmacy, silently acting on a misheard medicine name is the failure that actually matters.

   Covered by `__tests__/inbound-media.test.ts` (15 cases). Verified end to end with real synthesized speech: "I need two panadol tablets delivered to house five gulberg lahore" transcribed correctly in ~4.8s.

6. **Production Readiness (Phase B) — Testing**
   - Setup Vitest, React Testing Library, and Playwright.
   - Write unit/integration tests for: `OrderDetailsModal`, `KanbanBoard`, Driver App components, Backend Server Actions.
   - Write E2E tests for Admin and Driver workflows.
