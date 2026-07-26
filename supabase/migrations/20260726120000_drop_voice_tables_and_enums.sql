-- Two changes:
--   1. Drop the voice-call intake tables. The pipeline (call_transcripts →
--      order_drafts → /api/process-calls → packages/langgraph) was never wired
--      to a live Twilio Voice trigger and all four tables are empty. Voice
--      intake moves to future work; the code was removed alongside this.
--      order_items goes too: orders.items (JSONB) has been the real source of
--      truth since the WhatsApp agent became the primary intake path, and the
--      normalised copy was only ever written by the drafts/langgraph flow.
--   2. Replace the TEXT + CHECK value sets with real Postgres enum types, so
--      the values are enforced by the type system and land in the generated
--      TypeScript as unions rather than bare `string`.

-- ── 1. Drop the voice/draft pipeline ─────────────────────────────────────────
drop table if exists public.order_items    cascade;
drop table if exists public.order_drafts   cascade;
drop table if exists public.call_transcripts cascade;

-- Orphan from before the migration set existed: no code reads it, nothing
-- populates it (there is no auth.users trigger), and it is not created by any
-- migration in this directory.
drop table if exists public.profiles cascade;

-- ── 2. Enum types ────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type public.order_status as enum (
      'pending', 'confirmed', 'assigned', 'picked_up',
      'in_transit', 'delivered', 'cancelled', 'needs_attention'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum ('cod', 'jazzcash');
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum ('unpaid', 'paid');
  end if;
  if not exists (select 1 from pg_type where typname = 'escalation_reason') then
    create type public.escalation_reason as enum (
      'no_active_drivers', 'all_declined', 'prescription_review'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'location_source') then
    create type public.location_source as enum (
      'whatsapp_pin', 'geocoded', 'manual_pin', 'text_only'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'offer_response') then
    create type public.offer_response as enum (
      'accepted', 'declined', 'timed_out', 'superseded'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'org_member_role') then
    create type public.org_member_role as enum ('owner', 'admin', 'member');
  end if;
  if not exists (select 1 from pg_type where typname = 'support_request_status') then
    create type public.support_request_status as enum ('open', 'resolved');
  end if;
  if not exists (select 1 from pg_type where typname = 'drug_schedule') then
    create type public.drug_schedule as enum ('G', 'narcotic', 'psychotropic');
  end if;
end $$;

-- ── 3. Convert orders ────────────────────────────────────────────────────────
-- Partial indexes embed the old text values in their predicates, so they must be
-- dropped before the column type changes and rebuilt against the enum after.
drop index if exists public.idx_orders_status_created;
drop index if exists public.idx_orders_status;
drop index if exists public.idx_active_orders;
drop index if exists public.idx_orders_assigned_driver;
drop index if exists public.idx_orders_business_status;

-- The driver-count trigger's WHEN clause references orders.status, and Postgres
-- refuses to alter a column a trigger definition depends on. Drop and recreate.
drop trigger if exists orders_driver_count_sync on public.orders;
drop trigger if exists orders_driver_count_on_insert on public.orders;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders drop constraint if exists orders_escalation_reason_check;
alter table public.orders drop constraint if exists orders_dropoff_source_check;
alter table public.orders drop constraint if exists orders_pickup_source_check;

alter table public.orders alter column status            drop default;
alter table public.orders alter column payment_method    drop default;
alter table public.orders alter column payment_status    drop default;

alter table public.orders
  alter column status            type public.order_status      using status::text::public.order_status,
  alter column payment_method    type public.payment_method    using payment_method::text::public.payment_method,
  alter column payment_status    type public.payment_status    using payment_status::text::public.payment_status,
  alter column escalation_reason type public.escalation_reason using nullif(escalation_reason,'')::text::public.escalation_reason,
  alter column dropoff_source    type public.location_source   using nullif(dropoff_source,'')::text::public.location_source,
  alter column pickup_source     type public.location_source   using nullif(pickup_source,'')::text::public.location_source;

alter table public.orders alter column status         set default 'pending'::public.order_status;
alter table public.orders alter column payment_method set default 'cod'::public.payment_method;
alter table public.orders alter column payment_status set default 'unpaid'::public.payment_status;

create index if not exists idx_orders_status_created
  on public.orders (status, created_at desc);
create index if not exists idx_orders_status
  on public.orders (status)
  where status not in ('delivered', 'cancelled');
create index if not exists idx_active_orders
  on public.orders (status, created_at desc)
  where status in ('pending', 'confirmed', 'assigned', 'picked_up', 'in_transit');
create index if not exists idx_orders_assigned_driver
  on public.orders (assigned_driver_id, status)
  where assigned_driver_id is not null;
create index if not exists idx_orders_business_status
  on public.orders (business_id, status);

create trigger orders_driver_count_on_insert
  after insert on public.orders
  for each row when (new.assigned_driver_id is not null)
  execute function public.sync_driver_active_order_count();

create trigger orders_driver_count_sync
  after update on public.orders
  for each row when (
    old.assigned_driver_id is distinct from new.assigned_driver_id
    or old.status is distinct from new.status
  )
  execute function public.sync_driver_active_order_count();

-- ── 4. Convert the remaining value sets ──────────────────────────────────────
alter table public.order_offers drop constraint if exists order_offers_response_check;
alter table public.order_offers
  alter column response type public.offer_response
  using nullif(response,'')::text::public.offer_response;

alter table public.organization_members drop constraint if exists organization_members_role_check;
alter table public.organization_members alter column role drop default;
alter table public.organization_members
  alter column role type public.org_member_role using role::text::public.org_member_role;
alter table public.organization_members alter column role set default 'member'::public.org_member_role;

alter table public.support_requests drop constraint if exists support_requests_status_check;
alter table public.support_requests alter column status drop default;
alter table public.support_requests
  alter column status type public.support_request_status
  using status::text::public.support_request_status;
alter table public.support_requests alter column status set default 'open'::public.support_request_status;

alter table public.products drop constraint if exists products_drug_schedule_check;
alter table public.products
  alter column drug_schedule type public.drug_schedule
  using nullif(drug_schedule,'')::text::public.drug_schedule;
