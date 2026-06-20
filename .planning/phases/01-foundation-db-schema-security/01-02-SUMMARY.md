---
phase: 01-foundation-db-schema-security
plan: "01-02"
subsystem: database
tags: [postgres, supabase, migrations, triggers, plpgsql]

requires:
  - phase: 01-foundation-db-schema-security
    provides: businesses, customers, drivers tables
provides:
  - Created assignments table for driver-assignment tracking
  - Created order_items table for normalized order items
  - Updated orders table with business_id and customer_id FKs
  - Implemented PL/pgSQL sync_driver_active_order_count trigger
  - Modified drafts.ts approveDraft to map name -> item_name
affects: [all subsequent plans and phases]

tech-stack:
  added: []
  patterns: [PG trigger with TG_OP for INSERT/UPDATE safety, GREATEST for count clamping]

key-files:
  created:
    - supabase/migrations/20260620_03_create_assignments_order_items.sql
    - supabase/migrations/20260620_04_update_orders_table.sql
  modified:
    - apps/web/src/app/actions/drafts.ts

key-decisions:
  - "Safeguarded the sync_driver_active_order_count function using TG_OP check so it is compatible with both INSERT and UPDATE triggers without raising OLD-reference exceptions on insert."

patterns-established:
  - "Use GREATEST(active_order_count - 1, 0) to avoid negative driver order counts."

requirements-completed: [REQ-DB-004]

duration: 15min
completed: 2026-06-20
---

# Plan 01-02: Schema Updates & Triggers Summary

**Completed database schema updates by creating order_items and assignments tables, linking orders to businesses/customers, and adding an active_order_count auto-sync trigger.**

## Performance

- **Duration:** 15 min
- **Started:** 2026-06-20T15:11:18Z
- **Completed:** 2026-06-20T15:12:26Z
- **Tasks:** 4
- **Files modified/created:** 2 created, 1 modified

## Accomplishments
- Created migration for `assignments` and `order_items` tables with RLS.
- Altered `orders` table to reference `businesses`, `customers`, and the new `drivers` tables (fixing the old `auth.users` reference).
- Implemented a robust PL/pgSQL trigger function to keep `drivers.active_order_count` in sync on both order inserts and updates.
- Updated the Next.js `approveDraft` server action in `drafts.ts` to insert into `order_items` with the correct column name `item_name`.

## Task Commits

1. **Task 2.1 - 2.4: Schema Updates & Triggers** - `e588cee` (feat)

## Files Created/Modified
- `supabase/migrations/20260620_03_create_assignments_order_items.sql` - assignments/order_items table creation
- `supabase/migrations/20260620_04_update_orders_table.sql` - orders FK changes and active_order_count trigger
- `apps/web/src/app/actions/drafts.ts` - adjusted database fields to match schema

## Decisions Made
- Added a safeguard for `OLD` row variable inside PL/pgSQL using `TG_OP = 'INSERT'` and `TG_OP = 'UPDATE'` checks to prevent errors during inserts.

## Deviations from Plan
- None - plan executed exactly as written.

## Next Phase Readiness
- Database migrations and triggers are completed. Ready to proceed with Plan 01-03 Twilio signature validation and GET /health API endpoint.
