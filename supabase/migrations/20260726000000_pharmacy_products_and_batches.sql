-- Pharmacy product model: DRAP-required catalog fields + batch/expiry tracking.
--
-- Why: a pharmacy product is not one row. The Drugs (Labelling and Packing)
-- Rules 1986 require a medicine to carry its generic (INN) name, strength,
-- manufacturer, DRAP registration number, batch number, expiry date and maximum
-- retail price; pharmacies must keep batch + expiry records and dispense
-- first-expiry-first-out. A single `in_stock_quantity` integer cannot express
-- "50 units expiring 2027-03 and 30 expiring 2026-09", so stock moves into
-- product_batches and `products` keeps the catalog identity.
--
-- Batches are OPT-IN per product: a product with no batch rows keeps using
-- products.in_stock_quantity directly, so restaurant/grocery tenants and all
-- existing data are unaffected. reserve_stock() handles both shapes.

-- ── 1. Catalog identity (DRAP label particulars) ─────────────────────────────
alter table public.products
  add column if not exists generic_name         text,   -- INN, e.g. "Paracetamol"
  add column if not exists strength             text,   -- e.g. "500mg"
  add column if not exists dosage_form          text,   -- tablet / syrup / inhaler …
  add column if not exists pack_size            text,   -- e.g. "strip of 10"
  add column if not exists manufacturer         text,
  add column if not exists drap_reg_no          text,   -- DRAP registration number
  add column if not exists drug_schedule        text,   -- null = unscheduled
  add column if not exists prescription_required boolean not null default false;

-- Scheduled/controlled classes (Punjab Drug Rules 2017 Sch. G, CNS Act 1997).
alter table public.products drop constraint if exists products_drug_schedule_check;
alter table public.products
  add constraint products_drug_schedule_check
  check (drug_schedule is null or drug_schedule in ('G', 'narcotic', 'psychotropic'));

-- `price` is the maximum retail price. DRAP fixes MRP for many medicines and
-- selling above it is an offence, so the catalog price IS the ceiling and the
-- agent quotes it verbatim.
comment on column public.products.price is
  'Maximum retail price (MRP). For pharmacy tenants this is a legal ceiling.';

-- Promote the two attributes that previously lived in metadata JSONB.
update public.products
   set prescription_required = coalesce(
         (metadata ->> 'prescription_required')::boolean, false)
 where metadata ? 'prescription_required'
   and prescription_required = false;

update public.products
   set strength = nullif(metadata ->> 'dosage', '')
 where strength is null
   and nullif(metadata ->> 'dosage', '') is not null;

-- ── 2. search_text now covers the generic name ───────────────────────────────
-- Customers ask for "paracetamol" when the product is "Panadol". A generated
-- column's expression cannot be altered in place, so drop and rebuild it (the
-- trigram index goes with the column and is recreated below).
drop index if exists public.products_search_trgm_idx;
alter table public.products drop column if exists search_text;
alter table public.products
  add column search_text text
  generated always as (
    lower(
      coalesce(name, '') || ' ' ||
      coalesce(generic_name, '') || ' ' ||
      coalesce(metadata ->> 'aliases', '')
    )
  ) stored;

create index if not exists products_search_trgm_idx
  on public.products using gin (search_text gin_trgm_ops);

-- ── 3. Stock lots ────────────────────────────────────────────────────────────
create table if not exists public.product_batches (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products(id)   on delete cascade,
  -- Denormalised so RLS and reserve_stock can scope without joining products.
  business_id   uuid not null references public.businesses(id) on delete cascade,
  batch_number  text not null,
  expiry_date   date not null,
  quantity      integer not null default 0 check (quantity >= 0),
  received_at   timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint product_batches_unique_batch unique (product_id, batch_number)
);

-- FIFO = first-expiry-first-out: the dispensing order the rules require.
create index if not exists product_batches_fifo_idx
  on public.product_batches (product_id, expiry_date)
  where quantity > 0;
create index if not exists product_batches_business_idx
  on public.product_batches (business_id);
-- Powers the "expiring in 30/60/90 days" report.
create index if not exists product_batches_expiry_idx
  on public.product_batches (business_id, expiry_date)
  where quantity > 0;

drop trigger if exists product_batches_updated_at on public.product_batches;
create trigger product_batches_updated_at
  before update on public.product_batches
  for each row execute function public.update_updated_at_column();

-- RLS must be preceded by table grants, or the API role never reaches the
-- policy at all (the support_requests lesson).
grant select, insert, update, delete on public.product_batches to authenticated;
alter table public.product_batches enable row level security;

drop policy if exists product_batches_member_all on public.product_batches;
create policy product_batches_member_all on public.product_batches
  for all
  using (
    business_id in (
      select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
    )
  )
  with check (
    business_id in (
      select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
    )
  );

-- ── 4. Keep products.in_stock_quantity as the batch total ────────────────────
-- Only for products that actually have batches; batch-less products keep their
-- directly-managed quantity untouched.
create or replace function public.sync_product_stock_from_batches()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id uuid;
begin
  v_product_id := coalesce(new.product_id, old.product_id);

  update public.products p
     set in_stock_quantity = coalesce((
           select sum(b.quantity)
             from public.product_batches b
            where b.product_id = v_product_id
         ), 0),
         updated_at = now()
   where p.id = v_product_id;

  -- A moved batch (product_id changed) leaves the old parent stale.
  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    update public.products p
       set in_stock_quantity = coalesce((
             select sum(b.quantity)
               from public.product_batches b
              where b.product_id = old.product_id
           ), 0),
           updated_at = now()
     where p.id = old.product_id;
  end if;

  return null;
end;
$$;

drop trigger if exists product_batches_sync_stock on public.product_batches;
create trigger product_batches_sync_stock
  after insert or update or delete on public.product_batches
  for each row execute function public.sync_product_stock_from_batches();

-- ── 5. Expiry-aware, FIFO reservation ────────────────────────────────────────
-- Returns the batch allocation so the caller can (a) record which lot was
-- dispensed — DRAP requires that traceability for 3 years — and (b) hand back
-- exactly what it took if the order INSERT then fails.
--
-- Allocation shape:
--   [{"product_id":…,"batch_id":…,"batch_number":"B1","expiry_date":"2027-03-01","quantity":2}]
-- A batch-less product yields one entry with a null batch_id.
drop function if exists public.reserve_stock(uuid, jsonb);
create or replace function public.reserve_stock(
  p_business_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r            record;
  b            record;
  v_updated    integer;
  v_name       text;
  v_available  integer;
  v_remaining  integer;
  v_take       integer;
  v_has_batches boolean;
  v_expired    integer;
  v_alloc      jsonb := '[]'::jsonb;
begin
  if p_business_id is null then
    raise exception 'business_id is required' using errcode = '22023';
  end if;

  for r in
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    where nullif(e ->> 'product_id', '') is not null
    group by 1
    order by 1          -- stable lock order across concurrent orders
  loop
    if r.quantity is null or r.quantity <= 0 then
      raise exception 'Invalid quantity for product %', r.product_id
        using errcode = '22023';
    end if;

    select name into v_name
      from public.products
     where id = r.product_id and business_id = p_business_id;

    if v_name is null then
      raise exception 'Product % does not belong to this business', r.product_id
        using errcode = 'P0002';
    end if;

    select exists (
      select 1 from public.product_batches
       where product_id = r.product_id
    ) into v_has_batches;

    if not v_has_batches then
      -- Legacy / non-pharmacy path: single conditional UPDATE, unchanged.
      update public.products
         set in_stock_quantity = in_stock_quantity - r.quantity,
             updated_at = now()
       where id = r.product_id
         and business_id = p_business_id
         and in_stock_quantity >= r.quantity;

      get diagnostics v_updated = row_count;

      if v_updated = 0 then
        select in_stock_quantity into v_available
          from public.products
         where id = r.product_id and business_id = p_business_id;
        raise exception 'Insufficient stock for "%": requested %, available %',
          v_name, r.quantity, coalesce(v_available, 0)
          using errcode = 'P0001';
      end if;

      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object(
        'product_id', r.product_id,
        'batch_id',   null,
        'quantity',   r.quantity
      ));
      continue;
    end if;

    -- Pharmacy path: consume non-expired lots, soonest expiry first.
    v_remaining := r.quantity;

    for b in
      select id, batch_number, expiry_date, quantity
        from public.product_batches
       where product_id = r.product_id
         and business_id = p_business_id
         and quantity > 0
         and expiry_date >= current_date
       order by expiry_date asc, id asc
       for update
    loop
      exit when v_remaining <= 0;

      v_take := least(v_remaining, b.quantity);

      update public.product_batches
         set quantity = quantity - v_take,
             updated_at = now()
       where id = b.id;

      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object(
        'product_id',   r.product_id,
        'batch_id',     b.id,
        'batch_number', b.batch_number,
        'expiry_date',  b.expiry_date,
        'quantity',     v_take
      ));

      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      -- Distinguish "we never had it" from "we have it but it has expired" —
      -- the second is an operational problem the owner must see.
      select coalesce(sum(quantity), 0) into v_expired
        from public.product_batches
       where product_id = r.product_id
         and expiry_date < current_date
         and quantity > 0;

      if v_expired > 0 then
        raise exception
          'Insufficient in-date stock for "%": short by %, with % expired unit(s) on hand',
          v_name, v_remaining, v_expired
          using errcode = 'P0001';
      end if;

      raise exception 'Insufficient stock for "%": requested %, short by %',
        v_name, r.quantity, v_remaining
        using errcode = 'P0001';
    end if;
  end loop;

  return v_alloc;
end;
$$;

-- Compensating action, allocation-aware: puts each unit back in the lot it came
-- from rather than guessing.
drop function if exists public.restore_stock(uuid, jsonb);
create or replace function public.restore_stock(
  p_business_id uuid,
  p_allocation jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  for r in
    select nullif(e ->> 'batch_id', '')::uuid   as batch_id,
           nullif(e ->> 'product_id', '')::uuid as product_id,
           sum((e ->> 'quantity')::integer)     as quantity
    from jsonb_array_elements(coalesce(p_allocation, '[]'::jsonb)) e
    group by 1, 2
    order by 1, 2
  loop
    if r.quantity is null or r.quantity <= 0 then
      continue;
    end if;

    if r.batch_id is not null then
      update public.product_batches
         set quantity = quantity + r.quantity,
             updated_at = now()
       where id = r.batch_id
         and business_id = p_business_id;   -- trigger re-syncs the product total
    elsif r.product_id is not null then
      update public.products
         set in_stock_quantity = in_stock_quantity + r.quantity,
             updated_at = now()
       where id = r.product_id
         and business_id = p_business_id;
    end if;
  end loop;
end;
$$;

revoke all on function public.reserve_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.restore_stock(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_stock(uuid, jsonb) to service_role;
grant execute on function public.restore_stock(uuid, jsonb) to service_role;

-- ── 6. Prescription orders park for pharmacist approval ──────────────────────
-- Rx items are not auto-dispatched: the order lands as needs_attention so a
-- human clears it, reusing the existing escalation surface on the board.
alter table public.orders drop constraint if exists orders_escalation_reason_check;
alter table public.orders
  add constraint orders_escalation_reason_check
  check (escalation_reason is null
         or escalation_reason in ('no_active_drivers', 'all_declined', 'prescription_review'));
