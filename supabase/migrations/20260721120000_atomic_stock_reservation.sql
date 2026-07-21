-- Atomic stock reservation (audit findings C3 + C4).
--
-- Before this, both order-creation paths did a read-modify-write on
-- products.in_stock_quantity from application code:
--   * the WhatsApp agent (lib/agent/tools.ts) never touched stock at all, so
--     any quantity could be ordered regardless of inventory;
--   * POST /api/orders read the row, subtracted, and wrote it back, so two
--     concurrent requests could both read 10 and both write 2 — selling 16
--     units out of 10 — and Math.max(0, ...) hid the oversell instead of
--     failing.
--
-- reserve_stock() does the check and the decrement in a single conditional
-- UPDATE per product. Under READ COMMITTED a concurrent writer re-evaluates
-- the `in_stock_quantity >= quantity` predicate after the row lock is
-- released, so the loser of the race sees the decremented value and errors.

-- Guard rail: stock must never go negative, whatever the code does.
alter table public.products
  drop constraint if exists products_in_stock_quantity_non_negative;
alter table public.products
  add constraint products_in_stock_quantity_non_negative
  check (in_stock_quantity >= 0);

-- p_items: [{"product_id": "<uuid>", "quantity": 2}, ...]
-- Entries without a product_id are ignored (free-text order lines).
-- Raises on insufficient stock or unknown product; returns nothing on success.
create or replace function public.reserve_stock(
  p_business_id uuid,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_updated integer;
  v_name text;
  v_available integer;
begin
  if p_business_id is null then
    raise exception 'business_id is required' using errcode = '22023';
  end if;

  for r in
    -- Group duplicates so the same product listed twice reserves the sum, and
    -- order by id so concurrent callers take row locks in the same sequence
    -- (avoids deadlocks between overlapping orders).
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    where nullif(e ->> 'product_id', '') is not null
    group by 1
    order by 1
  loop
    if r.quantity is null or r.quantity <= 0 then
      raise exception 'Invalid quantity for product %', r.product_id
        using errcode = '22023';
    end if;

    update public.products
       set in_stock_quantity = in_stock_quantity - r.quantity,
           updated_at = now()
     where id = r.product_id
       and business_id = p_business_id
       and in_stock_quantity >= r.quantity;

    get diagnostics v_updated = row_count;

    if v_updated = 0 then
      select name, in_stock_quantity
        into v_name, v_available
        from public.products
       where id = r.product_id and business_id = p_business_id;

      if v_name is null then
        raise exception 'Product % does not belong to this business', r.product_id
          using errcode = 'P0002';
      end if;

      raise exception 'Insufficient stock for "%": requested %, available %',
        v_name, r.quantity, v_available
        using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

-- Compensating action: the order INSERT happens after the reservation, so a
-- failed insert must hand the stock back (no cross-statement transaction is
-- available over PostgREST).
create or replace function public.restore_stock(
  p_business_id uuid,
  p_items jsonb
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
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
    where nullif(e ->> 'product_id', '') is not null
    group by 1
    order by 1
  loop
    if r.quantity is null or r.quantity <= 0 then
      continue;
    end if;

    update public.products
       set in_stock_quantity = in_stock_quantity + r.quantity,
           updated_at = now()
     where id = r.product_id
       and business_id = p_business_id;
  end loop;
end;
$$;

-- SECURITY DEFINER + a caller-supplied business_id means these must not be
-- callable by end users directly; only trusted server code (service role)
-- may invoke them, and it checks org membership first.
revoke all on function public.reserve_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.restore_stock(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_stock(uuid, jsonb) to service_role;
grant execute on function public.restore_stock(uuid, jsonb) to service_role;
