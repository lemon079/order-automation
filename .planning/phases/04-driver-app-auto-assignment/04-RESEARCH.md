# Phase 4: Driver App & Auto-Assignment - Research

**Researched:** 2026-07-14
**Domain:** Capacitor mobile wrapping (Next.js 16 / Turborepo), offline-first sync in a webview, Postgres-level auto-assignment concurrency
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Capacitor, not Expo.** The driver app is a mobile-optimized **Next.js route inside `apps/web`** (e.g. `/driver`) wrapped in Capacitor. The existing `apps/driver` Expo skeleton is **legacy** — do not build on it.
- **Auto-assignment is purely order-count based** (fewest active orders), with `created_at` as the tiebreaker. Mirrors `packages/langgraph/src/nodes/assign-driver.ts`.
- **Offline-first for "Mark Delivered."** If the driver has no connection, the action is queued locally and synced to Supabase on reconnect.
- Driver timeout → **owner intervention** (surface on the dashboard; no complex reassignment automation in this phase).

### Claude's Discretion
- Exact offline storage mechanism (IndexedDB vs. native Preferences vs. localStorage).
- Exact hook point for auto-assignment (trigger vs. inline vs. listener) — recommend the simplest safe option.
- Capacitor config shape (`server.url` remote vs. static export) — recommend based on tradeoffs.

### Deferred Ideas (OUT OF SCOPE)
- Complex driver reassignment automation on timeout (owner handles manually).
- Polished native build pipeline / App Store distribution hardening.
- Mapping items to `product_ids` / `order_items` relational integrity (noted in `finalize_order`).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-4.1 | One-screen minimal driver UI (deliveries, address maps link, tap-to-call) | Standard client-side route; no new libs needed |
| REQ-4.2 | PIN login (reuse existing auth) + persist JWT on device | Persist JWT via `@capacitor/preferences` (native, survives webview clears) — §Standard Stack |
| REQ-4.3 | Mark Picked Up / Mark Delivered → existing PATCH API | Existing `PATCH /api/driver/orders/[id]` — no change needed |
| REQ-4.4 | Offline-first Mark Delivered: queue locally, sync on reconnect, pending-sync UI | §Decision 2 — app-level queue drained on network events |
| REQ-4.5 | Capacitor wrapping: buildable mobile app + config/scripts | §Decision 1 — `server.url` remote config |
| REQ-4.6 | Auto-assignment fewest-active-orders; leave pending if none active | §Decision 3 — atomic Postgres RPC called after finalize |
| REQ-4.7 | Driver timeout → owner intervention on dashboard | §Decision 3 (timeout note) — staleness surfaced on dashboard, no auto-reassign |
| REQ-4.8 | New-assignment awareness while app open (Realtime or poll) | Existing Supabase Realtime on `orders` (already enabled) |
</phase_requirements>

## Summary

Three genuinely-open technical decisions drive this phase. All other backend pieces (PIN→JWT auth, driver order APIs, `active_order_count` trigger, `assignments` audit table, Supabase Realtime) already exist and must be reused unchanged.

**Decision 1 (Capacitor wrapping):** The locked decision is that the driver UI is a route *inside `apps/web`* (`/driver`). `apps/web` contains many API route handlers, and Next.js confirms **API Routes are incompatible with `output: 'export'`** `[VERIFIED: nextjs.org/docs/messages/api-routes-static-export]`. Therefore a static export of the whole app is impossible, and a static export of only the `/driver` route is not extractable from an app that has server routes without splitting it into a separate build target. The simplest option that honors the locked decision is **Capacitor `server.url` pointing at the deployed `https://.../driver`**. Ionic officially labels `server.url` "not for production," but for a small internal driver app under this project's simplicity golden rule it is the least-friction working path; the one real weakness (blank screen if the app is *cold-launched* while offline) is acceptable because the required offline action (Mark Delivered) happens after the app is already open and is covered by Decision 2.

**Decision 2 (offline Mark Delivered):** Background Sync API + Service Workers are **not viable in Capacitor** — Background Sync is unsupported on iOS and service workers fail to register under `capacitor://localhost` `[VERIFIED: github.com/ionic-team/capacitor/issues/7069]`. Use an **app-level queue** persisted in `@capacitor/preferences` (native storage, survives webview data clears, identical API on web and native), drained on `@capacitor/network` `networkStatusChange` + the `window 'online'` event. Idempotency is handled by (a) deduping the queue by `order_id`, and (b) the existing PATCH endpoint being effectively idempotent (its `assignments` update is guarded with `.is('delivered_at', null)`).

**Decision 3 (auto-assignment hook):** Hook **inline right after `finalize_order` inserts the pending order**, but implement the assignment logic as an **atomic Postgres `SECURITY DEFINER` function called via `supabase.rpc()`**, serialized per-business with `pg_advisory_xact_lock(hashtext(business_id))`. This is the only option that is both simple and concurrency-safe against two orders racing for the same least-loaded driver. The function must **not** touch `active_order_count` — the existing `orders_driver_count_sync` trigger already increments it when `assigned_driver_id` goes NULL→value.

**Primary recommendation:** `server.url` Capacitor config + `@capacitor/preferences` offline queue drained on `@capacitor/network` events + an atomic per-business advisory-locked Postgres RPC called inline after `finalize_order`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Driver UI (`/driver`) | Frontend Server (Next.js route in `apps/web`) | Browser/webview | Locked: route inside `apps/web`; rendered client-side, served remotely into the native shell |
| Native shell / offline shell | Browser / Capacitor WebView | — | Capacitor wraps the remote URL; native plugins (Network, Preferences) bridge to the webview |
| JWT persistence | Browser (Capacitor Preferences → native store) | — | Token stored natively so it survives app restarts and webview cache clears |
| Offline queue + drain | Browser (webview JS) | Native (Network/Preferences plugins) | Queue logic runs in the webview; native plugins provide durable storage + reliable connectivity signal |
| Status PATCH (Mark Picked Up / Delivered) | API / Backend (existing route handler) | — | Existing `PATCH /api/driver/orders/[id]` — unchanged |
| Auto-assignment | Database (atomic RPC function) | API/Backend (`finalize_order` invokes RPC) | Concurrency correctness requires a DB-side atomic transaction; the tool just triggers it |
| `active_order_count` maintenance | Database (existing trigger) | — | Already handled by `orders_driver_count_sync`; assignment must not duplicate it |
| Timeout → owner intervention | Frontend Server (dashboard) | Database (staleness read) | Deferred to owner; dashboard highlights stale-assigned orders, no automation |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@capacitor/core` | 8.4.1 | Native runtime bridge | Official Ionic runtime; 2.4M weekly downloads `[VERIFIED: npm registry]` |
| `@capacitor/cli` | 8.4.1 | `cap init/add/sync/open` commands | Official CLI, pinned to core version `[VERIFIED: npm registry]` |
| `@capacitor/android` | 8.4.1 | Android native project | Official platform package `[VERIFIED: npm registry]` |
| `@capacitor/ios` | 8.4.1 | iOS native project | Official platform package `[VERIFIED: npm registry]` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@capacitor/network` | 8.0.1 | Reliable online/offline signal + `networkStatusChange` listener | Trigger for draining the offline queue — more reliable than `navigator.onLine` alone `[VERIFIED: npm registry]` |
| `@capacitor/preferences` | 8.0.1 | Native durable key-value storage | Persist JWT + the offline action queue; survives webview data clears `[VERIFIED: npm registry]` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `server.url` remote content | Static export of `/driver` into the shell | Impossible on `apps/web` (has API routes, incompatible with `output: 'export'`); would need a *separate* export-only build target — more moving parts, violates "route inside apps/web" |
| `@capacitor/preferences` queue | IndexedDB (`idb-keyval`) | IndexedDB is better for large/structured data, but the queue holds a handful of tiny records; Preferences is simpler and adds no web dependency. IndexedDB is also unreliable if the OS clears webview storage |
| `@capacitor/preferences` queue | `localStorage` | Works, but synchronous, size-capped, and cleared with webview data; Preferences persists natively |
| App-level queue | Background Sync API + Service Worker | Not viable in Capacitor: Background Sync unsupported on iOS, SW won't register under `capacitor://localhost` `[VERIFIED: capacitor#7069]` |
| Inline RPC auto-assignment | Postgres `AFTER INSERT` trigger on `orders` | A trigger fires on every path (voice + text + manual), but hides logic, complicates testing, and running SELECT...FOR UPDATE on `drivers` inside the insert transaction is harder to reason about |

**Installation:**
```bash
# from apps/web
npm i @capacitor/core @capacitor/network @capacitor/preferences
npm i -D @capacitor/cli
# platforms added after cap init:
npm i @capacitor/android @capacitor/ios
```

**Version verification (run at plan time — Capacitor releases frequently):**
```bash
npm view @capacitor/core version        # confirm ~8.x still current
npm view @capacitor/network version
npm view @capacitor/preferences version
```

## Package Legitimacy Audit

Ran `gsd-tools query package-legitimacy check --ecosystem npm` on all six packages.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@capacitor/core` | npm | published 2026-06-19 | 2.4M/wk | github.com/ionic-team/capacitor | SUS (too-new) | **Approved** — false positive |
| `@capacitor/cli` | npm | 2026-06-19 | 2.4M/wk | ionic-team/capacitor | SUS (too-new) | Approved — false positive |
| `@capacitor/android` | npm | 2026-06-19 | 2.3M/wk | ionic-team/capacitor | SUS (too-new) | Approved — false positive |
| `@capacitor/ios` | npm | 2026-06-19 | 1.8M/wk | ionic-team/capacitor | SUS (too-new) | Approved — false positive |
| `@capacitor/network` | npm | ~1 mo | high | ionic-team/capacitor-plugins | OK/SUS (too-new) | Approved — false positive |
| `@capacitor/preferences` | npm | ~1 mo | high | ionic-team/capacitor-plugins | OK/SUS (too-new) | Approved — false positive |

**Why the SUS verdicts are false positives:** All six are official `ionic-team` packages with millions of weekly downloads and a real, well-known source repo. The `too-new` flag fires only because Capacitor ships a new patch release roughly every few weeks, so the current version is always <90 days old. No `postinstall` scripts; none deprecated. **Safe to use.** The planner does not need a `checkpoint:human-verify` for these — the verdict is driven purely by release cadence, not by a genuine slopsquat/supply-chain signal.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as genuinely suspicious:** none

## Architecture Patterns

### System Architecture Diagram

```
                    Driver's phone (Capacitor native shell)
   ┌───────────────────────────────────────────────────────────────┐
   │  WKWebView / Android WebView                                    │
   │    loads server.url ──────────────► https://app/driver         │
   │                                                                 │
   │  Driver UI (client React)                                       │
   │   ├─ PIN login ──► POST /api/driver/auth/login ──► JWT          │
   │   │                    │                                        │
   │   │                    ▼ persist                                │
   │   │            @capacitor/preferences (native store)            │
   │   ├─ order list ◄─ GET /api/driver/orders (Bearer JWT)          │
   │   ├─ Realtime ◄─── supabase.channel('orders') (new assignment)  │
   │   └─ Mark Delivered ─┐                                          │
   │                      ▼                                          │
   │            navigator.onLine ?                                   │
   │              online │           │ offline                       │
   │                     ▼           ▼                               │
   │        PATCH /api/driver/  enqueue {order_id,status,ts}         │
   │        orders/[id]         → @capacitor/preferences queue       │
   │                     │           │                               │
   │                     │   @capacitor/network                      │
   │                     │   networkStatusChange(connected)          │
   │                     │           │ drain                         │
   │                     └───────────┴──► PATCH (replay, deduped)    │
   └───────────────────────────────────────────────────────────────┘
                                 │ HTTPS
                                 ▼
        Next.js API (apps/web)  ── PATCH sets status, stamps
        assignments.delivered_at (guarded), sends Twilio confirm

        finalize_order tool ──► supabase.rpc('assign_least_loaded_driver')
                                     │ (advisory-locked per business)
                                     ▼
        orders.assigned_driver_id set ──► existing trigger bumps
                                          drivers.active_order_count
```

Component-to-file mapping:

| Component | File |
|-----------|------|
| Driver UI route | `apps/web/src/app/driver/**` (new) |
| Offline queue + drain hook | `apps/web/src/lib/offline/queue.ts` (new) |
| Capacitor config | `apps/web/capacitor.config.ts` (new) |
| Auto-assignment RPC | new Supabase migration `*_auto_assign_function.sql` |
| RPC invocation | `apps/web/src/lib/agent/tools.ts` (`finalizeOrderTool`, after insert) |
| Existing status PATCH | `apps/web/src/app/api/driver/orders/[id]/route.ts` (unchanged) |

### Decision 1 — Capacitor wrapping: RECOMMENDATION = `server.url` remote

**What:** Capacitor loads the deployed `/driver` route directly into the native WebView. The native binary ships only a placeholder `webDir`; all UI comes from the remote HTTPS URL. The UI calls the same deployed API over HTTPS.

**Why (over static export):**
- `apps/web` has API route handlers. **`output: 'export'` is incompatible with API Routes** `[VERIFIED: nextjs.org/docs/messages/api-routes-static-export]`, so the whole app cannot be exported.
- A static export of *only* `/driver` cannot be carved out of an app that also serves server routes without creating a separate build target — extra config, extra CI, and it breaks the locked "route inside `apps/web`" decision.
- Next 16 App Router static export also forbids file-based dynamic routes without `generateStaticParams`; `/driver/orders/[id]` would need every order pre-generated at build time — impossible for live data `[CITED: nextjs.org/docs/app/guides/static-exports]`.
- CONTEXT explicitly says: "the goal is a working driver app, not a polished native build pipeline." `server.url` is the minimal working path.

**Known caveat (document, don't block):** Ionic states `server.url` is "not intended for production" — a **cold launch while fully offline shows a blank/error screen** because the shell isn't bundled `[VERIFIED: github.com/ionic-team/capacitor discussions/5075]`. This is acceptable here: the required offline action (Mark Delivered) is performed after the app is already open and online-loaded, and is covered by the Decision-2 queue. Note also Apple App Store Guideline 4.7 gray-area for `server.url` — relevant only if distributing via the App Store (out of scope this phase).

**`apps/web/capacitor.config.ts`:**
```ts
// Source: capacitorjs.com/docs/config
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.orderautomation.driver',
  appName: 'Driver',
  webDir: 'public', // placeholder — real content comes from server.url
  server: {
    url: 'https://YOUR-DEPLOYED-APP.vercel.app/driver',
    cleartext: false,
    // restrict in-app navigation to your own host
    allowNavigation: ['YOUR-DEPLOYED-APP.vercel.app'],
  },
};

export default config;
```

**Build / sync commands (run from `apps/web`):**
```bash
npx cap init Driver com.orderautomation.driver --web-dir public
npx cap add android
npx cap add ios          # macOS + Xcode only
npx cap sync             # copy config + plugins into native projects
npx cap open android     # or: npx cap open ios
# When only the remote URL changes, you rarely rebuild — the shell just re-points.
```

Add convenience scripts to `apps/web/package.json`:
```jsonc
"cap:sync": "cap sync",
"cap:android": "cap open android",
"cap:ios": "cap open ios"
```

**Monorepo note:** run all `cap` commands with `apps/web` as CWD so the native `android/` and `ios/` folders live beside the app they wrap. Turbopack/Next dev is unaffected — Capacitor never touches the Next build; it only points a WebView at a URL.

### Decision 2 — Offline Mark Delivered: RECOMMENDATION = app-level queue in Preferences, drained on network events

**What:** A tiny JSON queue stored via `@capacitor/preferences`. On "Mark Delivered"/"Mark Picked Up":
1. If online → PATCH immediately.
2. If offline (or PATCH fails with a network error) → push `{ order_id, status, queued_at }` to the queue (dedupe by `order_id` — a later status supersedes an earlier queued one for the same order).
3. Drain the queue when `@capacitor/network` emits `networkStatusChange { connected: true }` **and** on the `window 'online'` event (web fallback), replaying each PATCH; remove an item only on a 2xx or a "already delivered" style 4xx.

**Why not Background Sync / Service Worker:** Not viable in Capacitor — Background Sync is unsupported on iOS and service workers fail to register under the `capacitor://localhost` origin `[VERIFIED: github.com/ionic-team/capacitor issues/7069, #4122]`. An app-level queue works identically on both platforms and needs no service worker.

**Queue data shape:**
```ts
// Source: capacitorjs.com/docs/apis/preferences + apis/network
type QueuedAction = {
  orderId: string;
  status: 'in_transit' | 'delivered';
  queuedAt: string;   // ISO — for ordering / debugging
};
// stored as JSON string under Preferences key 'driver_action_queue'
```

**Drain flow:**
```ts
// Source: capacitorjs.com/docs/apis/network
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';

const KEY = 'driver_action_queue';

async function readQueue(): Promise<QueuedAction[]> {
  const { value } = await Preferences.get({ key: KEY });
  return value ? JSON.parse(value) : [];
}
async function writeQueue(q: QueuedAction[]) {
  await Preferences.set({ key: KEY, value: JSON.stringify(q) });
}

// dedupe by orderId: newest status wins
async function enqueue(action: QueuedAction) {
  const q = (await readQueue()).filter((a) => a.orderId !== action.orderId);
  q.push(action);
  await writeQueue(q);
}

async function drain(token: string) {
  const q = await readQueue();
  const remaining: QueuedAction[] = [];
  for (const a of q) {
    try {
      const res = await fetch(`/api/driver/orders/${a.orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: a.status }),
      });
      // 2xx = done. Treat "not assigned / already delivered" (404/409) as terminal too.
      if (!res.ok && res.status >= 500) remaining.push(a); // only retry server/network faults
    } catch {
      remaining.push(a); // network error — keep for next reconnect
    }
  }
  await writeQueue(remaining);
}

// wire once at app start:
Network.addListener('networkStatusChange', (s) => { if (s.connected) drain(getToken()); });
window.addEventListener('online', () => drain(getToken()));
```

**Idempotency (avoid double-delivery):**
- Dedupe on `order_id` in the queue → multiple taps collapse to one replay.
- The existing PATCH is already safe to repeat: its `assignments` write uses `.is('delivered_at', null)`, so a second "delivered" is a no-op on the audit row. **Recommend one server tweak:** in the PATCH handler, if the order is already in the target status, short-circuit and return 200 (no-op) *before* re-sending the Twilio confirmation, so a replayed queued action cannot fire a duplicate WhatsApp message. This is the single most important idempotency fix.
- Because the queue is deduped and replays are terminal on 2xx/4xx, a queued PATCH plus a later manual PATCH converge to the same final state without double side effects.

**Pending-sync UI:** Keep the current queue (or a `Set<orderId>`) in React state; render a "Pending sync" badge on any order whose id is in the queue. Clear the badge when `drain` removes it. Optionally show a small header banner "N actions waiting to sync" bound to queue length. Optimistically mark the card delivered locally so the driver sees immediate feedback while offline.

### Decision 3 — Auto-assignment hook: RECOMMENDATION = inline `supabase.rpc()` to an atomic advisory-locked Postgres function

**What:** After `finalize_order` inserts the pending order, call `supabase.rpc('assign_least_loaded_driver', { p_order_id })`. The function runs inside a single transaction, takes a per-business advisory lock, picks the fewest-active-orders active driver (tiebreak `created_at`), and updates the order to `assigned` + inserts the `assignments` audit row. If no active driver exists, it does nothing and the order stays `pending`.

**Why inline RPC (over pure-TS inline, trigger, or dashboard listener):**
- **Concurrency:** Two orders finalizing at once would both read the same least-loaded driver in plain TS (read-then-write race) and both land on the same driver. Wrapping in a Postgres function with `pg_advisory_xact_lock(hashtext(business_id::text))` **serializes assignment per business**, so the second order sees the first's already-applied count and correctly picks the next driver (or the same one with count 2 if only one driver exists). Advisory lock is scoped per business, so different businesses never block each other.
- **Reuses existing infra correctly:** The function updates only `assigned_driver_id` + `status`. The existing `orders_driver_count_sync` trigger then bumps `active_order_count` (NULL→value path). The function must **not** touch `active_order_count` or it double-counts — key pitfall.
- **Explicit & testable** vs. an `AFTER INSERT` trigger (hidden magic, harder to unit-test, and doing driver SELECT...FOR UPDATE inside the insert transaction is subtle).
- **Not the dashboard listener option:** A Realtime listener on the dashboard would only assign when a browser tab is open — fragile and racy. Rejected.

**Function (new Supabase migration):**
```sql
-- Source: mirrors packages/langgraph/src/nodes/assign-driver.ts algorithm
CREATE OR REPLACE FUNCTION assign_least_loaded_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_business_id uuid;
  v_driver_id   uuid;
BEGIN
  SELECT business_id INTO v_business_id FROM orders WHERE id = p_order_id;
  IF v_business_id IS NULL THEN RETURN NULL; END IF;

  -- serialize assignment within this business (released at txn end)
  PERFORM pg_advisory_xact_lock(hashtext(v_business_id::text));

  SELECT id INTO v_driver_id
  FROM drivers
  WHERE business_id = v_business_id AND is_active = true
  ORDER BY active_order_count ASC, created_at ASC
  LIMIT 1;

  IF v_driver_id IS NULL THEN
    RETURN NULL;  -- no active driver → order stays 'pending'
  END IF;

  -- update ONLY these columns; the existing trigger maintains active_order_count
  UPDATE orders
  SET assigned_driver_id = v_driver_id, status = 'assigned'
  WHERE id = p_order_id AND assigned_driver_id IS NULL;  -- don't clobber a manual assign

  INSERT INTO assignments (order_id, driver_id) VALUES (p_order_id, v_driver_id);

  RETURN v_driver_id;
END;
$$;
```

**Invocation in `finalizeOrderTool` (after the order insert, `apps/web/src/lib/agent/tools.ts`):**
```ts
// after: const { data: order } = await supabase.from('orders').insert(...).select('id').single();
const { data: driverId, error: assignErr } = await supabase
  .rpc('assign_least_loaded_driver', { p_order_id: order.id });
if (assignErr) console.error('[finalize_order] auto-assign failed:', assignErr);
// order stays 'pending' (dashboard shows unassigned) if driverId is null — expected
```

**No-active-drivers case:** function returns NULL, order remains `pending`; the dashboard already renders pending/unassigned orders and the owner's manual dropdown still works as override.

**Timeout → owner intervention (REQ-4.7):** No automation this phase. Surface staleness on the dashboard: an order still `assigned` (not `in_transit`) whose `assignments.assigned_at` is older than a threshold (e.g. 15 min) gets a visual "stale / needs attention" flag. This is a dashboard read (compute client-side from `assigned_at`, or a small SQL view) — no reassignment logic, matching the locked decision.

### Anti-Patterns to Avoid
- **Manually incrementing `active_order_count` in the assignment function** — the existing trigger already does it; doing both double-counts. (Note: `assign-driver.ts` also relies on the trigger and does not touch the count — mirror that.)
- **Using `output: 'export'` on `apps/web`** — build fails; the app has API routes.
- **Registering a Service Worker for offline sync in Capacitor** — won't register under `capacitor://localhost`; wasted effort.
- **Draining the queue only on `navigator.onLine`** — unreliable in a webview; also subscribe to `@capacitor/network` `networkStatusChange`.
- **Re-sending the Twilio delivered-confirmation on a replayed PATCH** — short-circuit already-delivered orders server-side first.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Reliable online/offline detection in webview | Custom polling of a health endpoint | `@capacitor/network` `networkStatusChange` | Native connectivity signal; `navigator.onLine` lies in webviews |
| Durable on-device storage | Raw IndexedDB wrapper / localStorage | `@capacitor/preferences` | Native persistence, survives webview clears, same API web+native |
| Concurrency-safe least-loaded pick | TS read-then-write with retries | Postgres advisory-locked RPC | DB transaction + advisory lock removes the race entirely |
| Active-order counting | New counting logic | Existing `orders_driver_count_sync` trigger | Already correct for assign/reassign/deliver/cancel |
| New-assignment push while app open | Custom polling loop | Existing Supabase Realtime on `orders` | Realtime already enabled (migration `_05_enable_realtime`) |

**Key insight:** Nearly everything except the three decisions above is already built. The failure mode for this phase is *rebuilding* existing infra (auth, counting, realtime, PATCH) — not missing libraries.

## Common Pitfalls

### Pitfall 1: Double-counting `active_order_count`
**What goes wrong:** The auto-assignment function increments `active_order_count` AND the existing trigger increments it → drivers appear twice as loaded, skewing future assignments.
**Why it happens:** Not realizing `orders_driver_count_sync` fires on `assigned_driver_id` NULL→value.
**How to avoid:** The RPC updates only `assigned_driver_id` + `status`; never `active_order_count`.
**Warning signs:** `active_order_count` climbs by 2 per assignment; drivers stop receiving orders.

### Pitfall 2: Race assigns two orders to one driver
**What goes wrong:** Two `finalize_order` calls read the same least-loaded driver before either commits.
**Why it happens:** Read-then-write without locking.
**How to avoid:** `pg_advisory_xact_lock(hashtext(business_id::text))` at the top of the RPC serializes per business.
**Warning signs:** One driver gets a burst while others stay idle under concurrent orders.

### Pitfall 3: Duplicate WhatsApp "delivered" message on queue replay
**What goes wrong:** A queued offline PATCH replays and re-fires the Twilio confirmation the customer already received.
**Why it happens:** PATCH handler always sends the message on `status === 'delivered'`.
**How to avoid:** Short-circuit in the handler when the order is already `delivered` (return 200 no-op before Twilio). Dedupe queue by `order_id`.
**Warning signs:** Customers report two "order delivered" WhatsApps.

### Pitfall 4: Blank screen on offline cold launch (`server.url`)
**What goes wrong:** Driver opens the app with no signal → blank/error page.
**Why it happens:** `server.url` fetches the shell from the network at launch; nothing is bundled.
**How to avoid:** Accept for this phase (offline action happens after online load). If it becomes a real problem, migrate `/driver` to a dedicated static-export build target (future work).
**Warning signs:** Drivers in dead zones can't open the app at all.

### Pitfall 5: JWT lost on app restart
**What goes wrong:** Driver has to re-enter PIN every launch.
**Why it happens:** Token kept only in memory or in webview storage that Capacitor may clear.
**How to avoid:** Persist the JWT with `@capacitor/preferences`; read it on app start.
**Warning signs:** Frequent re-login prompts.

## Code Examples

### Persist + read JWT natively
```ts
// Source: capacitorjs.com/docs/apis/preferences
import { Preferences } from '@capacitor/preferences';
await Preferences.set({ key: 'driver_jwt', value: token }); // after login
const { value: token } = await Preferences.get({ key: 'driver_jwt' }); // on app start
```

### Online-aware submit
```ts
import { Network } from '@capacitor/network';
async function markDelivered(orderId: string, token: string) {
  const { connected } = await Network.getStatus();
  if (!connected) { await enqueue({ orderId, status: 'delivered', queuedAt: new Date().toISOString() }); return; }
  try {
    const res = await fetch(`/api/driver/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'delivered' }),
    });
    if (!res.ok) throw new Error(String(res.status));
  } catch {
    await enqueue({ orderId, status: 'delivered', queuedAt: new Date().toISOString() });
  }
}
```

## Runtime State Inventory

This phase adds new surfaces; it is not a rename/refactor. State touched:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `orders`, `drivers`, `assignments` in Supabase — read/written by existing APIs + new RPC | New migration adds `assign_least_loaded_driver` function; no data migration (new orders only) |
| Live service config | Deployed Next.js HTTPS URL is hardcoded in `capacitor.config.ts` `server.url` | Set per environment; update on domain change |
| OS-registered state | Capacitor generates native `apps/web/android/` + `apps/web/ios/` projects (app id `com.orderautomation.driver`) | Commit or gitignore per team preference; re-run `cap sync` after plugin changes |
| Secrets/env vars | JWT stored on device via Preferences; Supabase service role stays server-side only | Never ship service-role key into the webview bundle — driver UI uses only the JWT + public API |
| Build artifacts | New `android/`/`ios/` folders; `@capacitor/*` in `apps/web` node_modules | `npx cap sync` after installs |

**Nothing found requiring data migration of existing rows** — auto-assignment applies to newly finalized orders; historical orders are untouched.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node / npm | Capacitor CLI, installs | ✓ (repo builds) | project toolchain | — |
| Xcode | `cap add ios`, iOS build | ✗ unknown (macOS host present) | — | Ship Android first; iOS optional this phase |
| Android Studio / SDK | `cap add android`, APK build | ✗ unknown | — | Required for Android build — planner should add a checkpoint to confirm |
| Deployed HTTPS URL | `server.url` target | ✗ not yet confirmed | — | Use a tunnel (e.g. dev HTTPS) for testing; production URL required for release |

**Missing dependencies with no fallback:** Android Studio / Xcode are needed to actually build the native binary. The web UI + offline queue + RPC can all be built and tested in the browser without them; only the final `cap open`/device build needs the native toolchains. Planner should gate the native-build task behind a `checkpoint:human-verify` confirming Android Studio (and optionally Xcode) are installed and a deployed HTTPS URL exists.

## Security Domain

`security_enforcement` not disabled in config → applicable.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Reuse existing PIN→JWT (`signDriverToken`/`verifyDriverToken`); do not weaken |
| V3 Session Management | yes | JWT persisted via `@capacitor/preferences` (native store), not exposed to other origins; `allowNavigation` restricts webview to own host |
| V4 Access Control | yes | Existing PATCH verifies `assigned_driver_id = me`; RPC is `SECURITY DEFINER` and scopes by `business_id` |
| V5 Input Validation | yes | PATCH already whitelists `status ∈ {in_transit, delivered}`; keep that guard on replayed queued actions |
| V6 Cryptography | no | No new crypto; bcrypt/JWT already in place |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Service-role key leaking into mobile bundle | Information Disclosure | Driver webview uses only the JWT + public API; service role stays server-side (`tools.ts`, route handlers) |
| Replayed/forged offline PATCH double-effects | Tampering / Repudiation | Server-side idempotency (already-delivered no-op), `.is('delivered_at', null)` guard, queue dedupe |
| Open in-app navigation to arbitrary URLs | Spoofing | `server.allowNavigation` pinned to your host; `cleartext: false` |
| Cross-business assignment | Elevation | RPC filters `drivers` by the order's `business_id`; UPDATE guarded `assigned_driver_id IS NULL` |

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Expo/React Native driver app (`apps/driver`) | Capacitor-wrapped Next.js `/driver` route | Locked in STATE.md | `apps/driver` is legacy; ignore it |
| Service Worker + Background Sync for offline | App-level queue on native storage | Ongoing (iOS never shipped Background Sync) | SW path is a dead end in Capacitor |
| Manual driver dropdown only | Auto-assignment RPC + manual override | This phase | Owner no longer assigns every order |

**Deprecated/outdated:**
- `apps/driver` Expo skeleton — legacy, do not extend.
- Any static-export plan for `apps/web` — blocked by API routes.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Deployed HTTPS URL for `/driver` exists (or will) for `server.url` | Decision 1 | Without it, only local-tunnel testing is possible; blocks device release |
| A2 | Android Studio / Xcode availability unknown on the build host | Environment | Native binary can't be produced until installed |
| A3 | App will typically be cold-launched while online (offline launch acceptable) | Decision 1 caveat | If drivers frequently launch offline, need static-export shell (future work) |
| A4 | `orders.status='delivered'` re-PATCH is safe to no-op server-side (assumes handler can be tweaked) | Decision 2 idempotency | If handler can't short-circuit, duplicate Twilio messages possible |
| A5 | App Store distribution not required this phase (Guideline 4.7 gray area not blocking) | Decision 1 | If App Store release is needed, `server.url` may be rejected → static-export path required |

**These are the items discuss-phase/planner should confirm with the owner before locking.**

## Open Questions

1. **Is there a deployed HTTPS URL yet, and will the driver app be App-Store distributed?**
   - What we know: `server.url` needs a stable HTTPS host; App Store 4.7 is a gray area for `server.url`.
   - What's unclear: deployment target + distribution channel.
   - Recommendation: Confirm before the native-build task; if App Store distribution is required, plan the static-export split as a follow-up.

2. **Android-only or Android+iOS this phase?**
   - What we know: iOS needs macOS+Xcode; Android needs Android Studio.
   - Recommendation: Ship Android first (fewer constraints); treat iOS as optional stretch.

## Sources

### Primary (HIGH confidence)
- npm registry — verified versions: `@capacitor/core` 8.4.1, `@capacitor/cli` 8.4.1, `@capacitor/android` 8.4.1, `@capacitor/ios` 8.4.1, `@capacitor/network` 8.0.1, `@capacitor/preferences` 8.0.1
- nextjs.org/docs/messages/api-routes-static-export — API Routes incompatible with `output: 'export'`
- nextjs.org/docs/app/guides/static-exports — dynamic routes require `generateStaticParams`
- github.com/ionic-team/capacitor issues #7069, #4122 — service workers fail under `capacitor://localhost`, Background Sync unsupported on iOS
- capacitorjs.com/docs/apis/network, /apis/preferences — plugin APIs
- Existing codebase: `assign-driver.ts` (algorithm), `20260620_04_update_orders_table.sql` (`active_order_count` trigger), `tools.ts` (`finalize_order`), `api/driver/orders/[id]/route.ts` (PATCH)

### Secondary (MEDIUM confidence)
- github.com/ionic-team/capacitor discussions/5075 — `server.url` not intended for production (offline-launch + Apple 4.7 caveats)
- WebSearch consensus on Capacitor `server.url` remote-content behavior

### Tertiary (LOW confidence)
- Advisory-lock hashing choice (`hashtext(business_id::text)`) — standard Postgres pattern but not from a single canonical doc; verify collision-tolerance is acceptable (advisory locks tolerate hash collisions as over-serialization, which is safe here)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all versions verified on npm registry
- Capacitor decision: HIGH — static-export blocker verified against Next docs; `server.url` tradeoffs from Ionic sources
- Offline decision: HIGH — SW/Background-Sync unviability verified against Capacitor issues
- Auto-assignment decision: HIGH — concurrency reasoning grounded in the actual trigger source
- Environment/native toolchain: LOW — Android Studio/Xcode presence unverified on host

**Research date:** 2026-07-14
**Valid until:** 2026-08-13 (30 days; re-check Capacitor patch version at plan time — it ships frequently)
