# Application Audit — 2026-07-18

Full audit of the web app (`apps/web`), shared packages, and Supabase schema.
**30 findings — 4 CRITICAL, 9 HIGH, 17 MEDIUM/LOW.**

> **Remediation status (2026-07-27):** all 4 CRITICAL and H1–H9 are now closed —
> see commits `e2cba6c` (C1, C2), `f08108c` (C3, C4, H4), `c2df063` (H1–H3).
> Fixed items are marked ✅ below.
>
> H5 and H6 are **moot**: the voice-call draft prototype they describe
> (`/api/process-calls`, `actions/drafts.ts`, the `order_drafts` /
> `call_transcripts` tables) was removed entirely on 2026-07-26. The code paths
> no longer exist. Voice ordering was later rebuilt on the live WhatsApp webhook
> instead — see `lib/agent/transcribe.ts` — with no draft table involved.
>
> The MEDIUM/LOW list has not been re-audited since 2026-07-18 and should be
> assumed open.

Verified good: `.env.local` is gitignored and untracked; `next.config.ts` has no
`ignoreBuildErrors` / `ignoreDuringBuilds` escapes.

---

## 🔴 CRITICAL — fix before real traffic

### ✅ C1. [FIXED] Cross-tenant driver deletion (IDOR)
`apps/web/src/app/actions/drivers.ts:158-168`
`deleteDriverAction(anyOrgId, victimDriverId)` only checks `getUser()`, then does a
**service-role** `.from("drivers").delete().eq("id", driverId)` — no business/org
scoping, and service role bypasses RLS. Any logged-in user can delete any driver
in any tenant.
**Fix:** `requireOrgMembership(orgId)`, resolve the business, add `.eq("business_id", business.id)`.

### ✅ C2. [FIXED] Driver JWT secret falls back to a hardcoded string
`apps/web/src/lib/auth/driver-jwt.ts:3-7` — `|| "default-secret-driver-key-123456789"`
If `JWT_SECRET`/`SUPABASE_SERVICE_KEY` are unset in the web runtime, anyone can
forge a driver token for any `driverId`/`businessId` and use the service-role-backed
`/api/driver/*` endpoints. Also mixes DB key material with signing material.
**Fix:** require a dedicated `DRIVER_JWT_SECRET`; throw at startup if missing.

### ✅ C3. [FIXED] Agent order creation never checks or decrements stock (unlimited oversell)
`apps/web/src/lib/agent/tools.ts:199-213` (stock only *displayed* at `:112`)
A WhatsApp order for 500 units of a product with `in_stock_quantity = 2` is created
at full total; stock stays 2. Search-time stock text is advisory and stale by the
time `create_draft_order` runs.
**Fix:** re-validate + conditionally decrement inside one `SECURITY DEFINER` RPC
(`UPDATE ... WHERE in_stock_quantity >= qty`); fail the order if any item is short.

### ✅ C4. [FIXED] Stock decrement is a non-atomic read-modify-write, silently clamped
`apps/web/src/app/api/orders/route.ts:92-105`
Two concurrent POSTs (stock 10, qty 8 each) both read 10 and both write 2 → **16 units
sold from 10**. `Math.max(0, …)` hides oversell instead of erroring, and the deduction
runs *after* the order insert with no rollback.
**Fix:** single atomic statement/RPC; fail the order when 0 rows are updated.

---

## 🟠 HIGH

### ✅ H1. [FIXED] `PATCH /api/orders/[id]` — no org check, no field allowlist, no status guard
`apps/web/src/app/api/orders/[id]/route.ts:56-80` (GET at `:23-27` also unscoped)
`{"status":"delivered","total_amount":0,"assigned_driver_id":"<other>"}` applies as-is:
skips the state machine, rewrites totals, and inserts an `assignments` row (`:90`) even
when nothing changed. The `orders` RLS UPDATE policy has no `WITH CHECK`, so
`business_id` can be rewritten to another tenant.
**Fix:** allowlist mutable fields (Zod), verify org membership, validate transitions.

### ✅ H2. [FIXED] `updateBusinessSettings` accepts an arbitrary `businessId`, no membership check
`apps/web/src/app/actions/settings.ts:20-25`
Lets a caller retarget another tenant's `jazzcash_number` — which the driver order
endpoint serves to customers → **payment redirection**.
**Fix:** `requireOrgMembership(orgId)` and scope by `organization_id`.

### ✅ H3. [FIXED] Cross-business conversation bleed in the agent
`apps/web/src/app/api/v1/webhook/whatsapp/route.ts:55` (`thread_id: from`) +
`apps/web/src/lib/agent/nodes.ts:15-17` (context never refreshed)
A customer who messages Business A then Business B resumes A's full history; the agent
greets as A while `business_id` points at B.
**Fix:** `thread_id: \`${businessId}:${from}\``; re-fetch context when `business_id` changes.

### ✅ H4. [FIXED] Agent silently prices unresolved items at 0
`apps/web/src/lib/agent/tools.ts:181-190`
A typo'd item name misses both the exact and `%ilike%` lookup → `price = 0` and the
order is confirmed to the customer as "Total: Rs. 0".
**Fix:** abort `create_draft_order` and return a tool error naming the unresolved item.

### H5. ✅ MOOT — Voice-call drafts inserted without `business_id` → invisible forever
`apps/web/src/app/api/process-calls/route.ts:102-118` vs `actions/drafts.ts:41`
The draft gets `business_id = NULL` (never matches the drafts query) and the transcript
is then marked `processed = true`, so it can never be reprocessed.
**Fix:** include `business_id: transcript.business_id`; backfill NULL rows.

### H6. ✅ MOOT — `rejectDraft` has no org verification
`apps/web/src/app/actions/drafts.ts:194-200` — relies solely on RLS, unlike
`approveDraft` which correctly compares `business_id` (`:109`).
**Fix:** add `orgId`, `requireOrgMembership`, `.eq("business_id", businessId)`.

### H7. ✅ FIXED — Twilio signature validation skipped outside production
`apps/web/src/app/api/v1/webhook/whatsapp/route.ts:99-108`
Any preview/staging deploy accepts unsigned webhooks driving the order agent.
`TWILIO_AUTH_TOKEN || ''` would also validate against an empty secret.
**Fix:** always validate; gate the bypass behind an explicit dev flag; fail closed.
**Done:** signature validation now runs unconditionally; the only bypass is
`TWILIO_SKIP_SIGNATURE_VALIDATION=true`, which is ignored when
`NODE_ENV=production`. A missing `TWILIO_AUTH_TOKEN` rejects rather than
validating against an empty secret.

### H8. ✅ FIXED — Driver PIN login has no rate limiting or lockout
`apps/web/src/app/api/driver/auth/login/route.ts:6-70`
Public (middleware allowlist) 4-digit PIN = 10k keyspace, brute-forceable in seconds,
yielding a 30-day token. Distinct 404 vs 401 also enumerates driver phone numbers.
**Fix:** per-phone/IP rate limit + lockout; uniform error response.
**Done:** `lib/auth/driver-auth.ts` applies scoped throttles (pin 10,
otp-send 3, otp-check 6) with lockout, and login returns a uniform error so
driver numbers can no longer be enumerated.

### H9. ✅ MOSTLY FIXED — Test suite cannot run; no CI
`apps/web/vitest.config.ts` (no `include`/`exclude`) collects the Playwright
`tests/*.spec.ts` files and throws. Root `package.json` has no `test` script and
`turbo.json` no `test` task, so the 2 real unit test files never run. No
`.github/workflows` exists.
**Fix:** scope vitest to `src/**/*.test.ts`; add root `test` + turbo task + CI.
**Done (2026-07-27):** `apps/web/vitest.config.ts` now excludes `**/tests/**`
(Playwright's directory), so the suite runs clean — 105 unit tests passing
where 11 spec files previously threw. Root `npm test` and a `test` turbo task
were added. **Still open:** no `.github/workflows` — nothing runs the suite
automatically on push.

---

## 🟡 MEDIUM / LOW

1. `approveDraft` returns 200 after `order_items` insert fails → order with zero items but a non-zero total. `actions/drafts.ts:161-169`
2. No `recursionLimit` and unguarded LLM call → validate↔agent loop throws, webhook swallows it, customer gets **silence**. `lib/agent/graph.ts:69-74`, `nodes.ts:58-66`
3. Unbounded conversation history (never trimmed) + duplicate-prone customer upsert using `.single()` with the error discarded. `lib/agent/nodes.ts:52-57`, `tools.ts:141-158`
4. `/api/process-calls` publicly reachable and service-role backed → cross-tenant processing + cost/DoS. `api/process-calls/route.ts:15-17`
5. Middleware public allowlist uses **prefix** matching — `/api/driver` also matches `/api/drivers`, `/api/driver-admin`. `packages/shared/src/supabase/middleware.ts:47-58`
6. 30-day driver tokens with no revocation; endpoints never re-check `is_active`. `lib/auth/driver-jwt.ts:22`
7. Dev seed data ("Dummy Org"/"Dummy Business", `whatsapp:+1234567890`) inside a production migration, squatting the UNIQUE constraint. `20260713173957_phase3_dashboard.sql:716-741` → move to `supabase/seed.sql`
8. `idx_orders_status` defined as *partial* then re-created as *full* under the same name with `IF NOT EXISTS` → silently skipped; the intended index does not exist.
9. Missing composite index for the hottest query: `orders(business_id, status, created_at DESC)`.
10. `20260718105057_add_business_phone_address.sql` lacks `IF NOT EXISTS` → re-run aborts the migration run.
11. Three **empty** migration files committed (two are name-duplicates): `20260713000000_phase1_foundation.sql`, `20260713000001_phase2_checkpoints.sql`, `20260713160505_phase1_foundation.sql`.
12. `profiles` table exists in `database.types.ts` but has **no migration** → CI/local/staging divergence.
13. Zod `Order`/`createOrderSchema` drift: `Order.items` typed as validated `OrderItem[]` while the column is untyped `Json` and `order_items` is the normalized source of truth.
14. `next.config.ts` sets `Access-Control-Allow-Origin: *` **with** `Allow-Credentials: true` on `/api/driver/:path*` — browsers reject this (already a TODO in-file).
15. Stale `revalidatePath('/org/${orgId}/drivers')` (3 sites) — real route is business-scoped, so the drivers list goes stale. `actions/drivers.ts:105,154,174`
16. Duplicate `cn()` helper (`apps/web/src/lib/utils.ts` vs `packages/ui/src/lib/utils.ts`); stray `apps/web/test.ts` scratch file.
17. Customers page renders hardcoded mock US/USD data (not wired to the `customers` table).

---

## Known open items (pre-existing, tracked separately)

- Business lookups resolve the org's **first** business rather than the URL's
  `businessId` — with 2+ businesses you read/write the wrong tenant's data.
- Twilio v1 webhook has **no driver `DONE {order#}` handler** (removed with the
  legacy webhook); `TWILIO_*` env vars are unset.
- Supabase migration-history table is out of sync with the live schema.

## Recommended fix order

1. **C1, C2** — auth/IDOR, small and contained.
2. **C3, C4** — stock integrity; one atomic `SECURITY DEFINER` RPC addresses both.
3. **H1, H2, H3** — order PATCH allowlist + org scoping, settings membership check, thread-id.
4. **H9** — get tests + CI running so regressions are caught.
5. Remaining HIGH, then MEDIUM cleanup.
