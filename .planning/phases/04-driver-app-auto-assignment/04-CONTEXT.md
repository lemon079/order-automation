# Phase 4 Context: Driver App & Auto-Assignment

> Compiled 2026-07-14 from ROADMAP.md, HANDOVER.md, STATE.md decisions, and a
> survey of the existing driver backend. This is the input contract for planning.

## Goal

Deliver a dead-simple, mobile-optimized driver experience wrapped in **Capacitor**,
and make driver assignment **automatic** (fewest active orders) so the owner no
longer has to assign every order by hand.

## Locked Decisions (do not relitigate)

- **Capacitor, not Expo.** The driver app is a mobile-optimized **Next.js route
  inside `apps/web`** (e.g. `/driver`) wrapped in Capacitor. STATE.md: "Decided
  on Capacitor for the Driver App to simplify offline caching." The existing
  `apps/driver` Expo skeleton is **legacy** — do not build on it.
- **Auto-assignment is purely order-count based** (fewest active orders), with
  `created_at` as the tiebreaker. Mirrors the existing
  `packages/langgraph/src/nodes/assign-driver.ts` algorithm.
- **Offline-first for "Mark Delivered."** If the driver has no connection, the
  action is queued locally and synced to Supabase on reconnect.
- Driver timeout → **owner intervention** (surface on the dashboard; no complex
  reassignment automation in this phase).

## What ALREADY EXISTS (reuse — do not rebuild)

**Driver backend API (`apps/web/src/app/api/driver/`):**
- `POST /api/driver/auth/login` — 4-digit PIN (bcrypt `pin_hash`) → JWT via
  `signDriverToken` / `verifyDriverToken` in `@/lib/auth/driver-jwt`. Looks up by
  `phone_number` or `whatsapp_number`, `is_active` only.
- `GET /api/driver/orders` — Bearer JWT → orders where
  `assigned_driver_id = me` and status in (`assigned`,`in_transit`).
- `GET /api/driver/orders/[id]` — single assigned order detail.
- `PATCH /api/driver/orders/[id]` — set status `in_transit` | `delivered`;
  stamps `assignments.picked_up_at` / `delivered_at`; on `delivered` sends the
  customer a Twilio WhatsApp confirmation.
- `GET|PATCH /api/driver/status` — driver reads/toggles own `is_active`.

**Database (Supabase):**
- `drivers` — `id, business_id, name, phone_number, whatsapp_number, is_active,
  active_order_count, pin_hash, created_at`. An **`active_order_count` trigger**
  auto-syncs as orders are assigned/delivered.
- `assignments` — audit trail: `order_id, driver_id, assigned_at, picked_up_at,
  delivered_at`.
- `orders` — `status` flows pending → assigned → in_transit → delivered;
  `assigned_driver_id`. Realtime is enabled on `orders`, `drivers`, `assignments`.

**Assignment gap:** the canonical agent's `finalize_order` tool
(`apps/web/src/lib/agent/tools.ts`) inserts orders as `status: 'pending'` with
**no driver**. Auto-assignment must hook in after finalize (or on the pending
insert) to pick the fewest-active-orders active driver for that `business_id`,
update the order to `assigned`, and write an `assignments` row. The dashboard's
manual dropdown remains as the owner override.

## Requirements (from ROADMAP Phase 4 + HANDOVER)

- REQ-4.1 One-screen minimal driver UI: active deliveries, what to deliver,
  address (Google Maps link), customer phone (tap-to-call).
- REQ-4.2 PIN login (reuse existing auth) + persist JWT on device.
- REQ-4.3 "Mark Picked Up" (→ in_transit) and "Mark Delivered" (→ delivered)
  buttons hitting the existing PATCH API.
- REQ-4.4 Offline-first: "Mark Delivered" while offline is queued locally
  (IndexedDB/localStorage) and synced on reconnect; UI shows pending-sync state.
- REQ-4.5 Capacitor wrapping: buildable to a mobile app; config + build scripts.
- REQ-4.6 Auto-assignment: on order finalize/pending, assign fewest-active-orders
  active driver; leave `pending` if none active (dashboard shows unassigned).
- REQ-4.7 Driver timeout → owner intervention surfaced on the dashboard.
- REQ-4.8 New-assignment awareness while the app is open (Supabase Realtime or
  poll).

## Constraints / Notes

- Canonical LLM is Gemini 2.5 Flash; canonical agent is `apps/web/src/lib/agent`.
- **Retained dashboard is the ORG-BASED one** at
  `apps/web/src/app/(root)/org/[orgId]/dashboard` (`dashboard-client.tsx`). The
  flat `apps/web/src/app/dashboard` page + catalog were removed on 2026-07-14;
  `/dashboard` is now a redirect to `/org/[orgId]/dashboard`. Any owner-facing
  dashboard change in this phase targets `dashboard-client.tsx`.
- Capacitor typically needs a static/exportable front-end; the driver UI talks to
  the deployed Next.js API over HTTPS (decide static-export-of-/driver vs.
  remote-URL Capacitor config in research).
- Keep RLS/business scoping intact; driver APIs use service-role + JWT business_id.
