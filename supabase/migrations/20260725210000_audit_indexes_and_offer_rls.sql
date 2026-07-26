-- Performance: the two hottest reads (dashboard board + orders list, and the
-- status-folded board) filter by business_id and sort/filter by created_at /
-- status. Only a business_id-alone index existed, forcing a sort every load and
-- every realtime refetch.
create index if not exists idx_orders_business_created
  on public.orders (business_id, created_at desc);
create index if not exists idx_orders_business_status
  on public.orders (business_id, status);

-- Security: order_offers previously had `USING (TRUE)` policies, letting ANY
-- authenticated user read and write EVERY tenant's offers via PostgREST directly
-- (the anon key + a session JWT). Replace with the same org-scoped pattern used
-- everywhere else. Driver-side offer inserts/responses run through the service
-- role (RLS-exempt); the web admin only needs to read + supersede its own offers.
drop policy if exists "authenticated_read_order_offers" on public.order_offers;
drop policy if exists "authenticated_all_order_offers" on public.order_offers;

do $$ begin
  create policy order_offers_member_select on public.order_offers for select using (
    order_id in (
      select o.id from public.orders o
      join public.businesses b on b.id = o.business_id
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
    )
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create policy order_offers_member_update on public.order_offers for update using (
    order_id in (
      select o.id from public.orders o
      join public.businesses b on b.id = o.business_id
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
    )
  );
exception when duplicate_object then null; end $$;
