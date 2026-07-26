# Order lifecycle — single source of truth

Traced end-to-end on 2026-07-21 (WhatsApp agent → kanban → driver app → delivered).

## The statuses

`orders.status` is constrained in the DB to seven values
(`supabase/migrations/20260119_create_orders_table.sql:7-8`):

`pending`, `confirmed`, `assigned`, `picked_up`, `in_transit`, `delivered`, `cancelled`

**Two of these are legal but never written by any code path:**

| Status | Reality |
|---|---|
| `confirmed` | No writer anywhere. Typed, labelled and coloured, but dead. |
| `picked_up` | No writer. The driver's "Mark Picked Up" button writes `in_transit`; only `assignments.picked_up_at` is stamped. |

They are kept in the constraint and the transition map for compatibility, and
the kanban now folds them into a visible column rather than dropping them.

## The transition map

Defined once in `packages/shared/src/schemas/order.ts` (`ORDER_TRANSITIONS` /
`canTransitionTo`) and consumed by all three enforcement points:

- `apps/web/src/app/api/orders/[id]/route.ts` — business dashboard writes
- `apps/web/src/app/api/driver/orders/[id]/route.ts` — driver app writes
- `.../dashboard/dashboard-helpers.ts` — client-side button gating (re-export)

```
pending    → assigned, cancelled
confirmed  → assigned, cancelled
assigned   → in_transit, delivered, cancelled
picked_up  → in_transit, delivered, cancelled
in_transit → delivered, cancelled
delivered  → (terminal)
cancelled  → (terminal)
```

`assigned → delivered` is permitted because the driver app offers "Mark
Delivered" without requiring a pickup tap first. The dashboard's old copy of
this map forbade it while the driver endpoint allowed it — that split is what
this consolidation fixes.

## The happy path

| Step | Writer | Status after |
|---|---|---|
| Customer orders on WhatsApp | `lib/agent/tools.ts` `create_draft_order` | `pending`, no driver |
| Business picks a driver on the board | `dashboard-client.tsx` → `PATCH /api/orders/[id]` | `assigned` |
| Driver taps "Mark Picked Up" | `PATCH /api/driver/orders/[id]` | `in_transit` (+ `assignments.picked_up_at`) |
| Driver taps "Mark Delivered" | same | `delivered` (+ `assignments.delivered_at`, WhatsApp confirmation) |

`drivers.active_order_count` is maintained by the `sync_driver_active_order_count()`
trigger, which decrements when status enters `delivered` or `cancelled`.

**Assignment is manual by design.** `create_draft_order` used to call the
`assign_least_loaded_driver` RPC inline, so every agent order jumped straight to
`assigned` and never appeared in the Pending column. The RPC still exists and can
be reintroduced behind a per-business "auto-assign" setting, but the default flow
is that a human picks the driver.

## Kanban board coverage

Four columns — Pending, Assigned, In Transit, Delivered. Since the DB allows
seven statuses, `dashboard-client.tsx` maps status → column explicitly
(`COLUMN_FOR_STATUS`): `confirmed` shows under Pending, `picked_up` under In
Transit. Previously any status outside the four literals was filtered out with
no counter and no warning.

`cancelled` is **deliberately** not on the board (it is not actionable work).
Cancelled orders remain visible on `/orders`, which renders a Cancelled badge.

## Known remaining drift

- **Two colour systems disagree.** The kanban uses `lib/order-status.ts`
  (`in_transit` → purple); `/orders` uses `ORDER_STATUS_CONFIG` in
  `lib/constants.ts` (`in_transit` → sky, `assigned` → purple). So `assigned`
  and `in_transit` look identical on the dashboard and different on the list.
- **`lib/order-status.ts` has dead branches** for values the CHECK constraint
  makes impossible: `preparing`, `processing`, `out for delivery` (space-separated,
  could never match), `completed`, `failed`, `new`, `draft`.
- **A second, unlocked assignment pipeline** exists in `packages/langgraph`
  (`nodes/assign-driver.ts`), reachable via `POST /api/process-calls`. Unlike the
  advisory-locked RPC it has no `assigned_driver_id IS NULL` guard, so it can
  double-assign and double-count `active_order_count`.
- **`packages/langgraph/src/tools/create_order.ts`** writes `pending` but is
  orphaned — never added to the compiled graph.
- The driver app renders raw snake_case for any status other than `in_transit`
  (`apps/driver/src/app/page.tsx:281,382`).
