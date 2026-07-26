-- ============================================================================
-- orders.assigned_driver_id had no foreign key.
--
-- Every other driver/order reference in the schema is constrained
-- (assignments.driver_id, order_offers.driver_id, both order_id columns), so
-- this was an oversight rather than a decision. Two consequences:
--
--   1. Integrity — an order could name a driver id that does not exist, and
--      deleting a driver silently left orders pointing at nothing.
--   2. PostgREST could not embed the driver on an order query. `select(...,
--      drivers:assigned_driver_id(name))` failed with PGRST200 because the
--      schema cache builds embeddings from foreign keys. That is what broke
--      the analytics CSV export.
--
-- ON DELETE SET NULL matches orders' other FKs: removing a driver should
-- unassign their orders, not delete the orders or block the removal. (In
-- practice assignments.driver_id RESTRICTs the delete anyway once a driver has
-- history, which is the stronger guard.)
--
-- Verified 0 orphan rows before adding, so this applies without a cleanup step.
-- ============================================================================

alter table public.orders
  add constraint orders_assigned_driver_id_fkey
  foreign key (assigned_driver_id) references public.drivers(id)
  on delete set null;

-- The dispatch cascade and the driver's own order list both filter on this
-- column; without an index each read is a sequential scan over all orders.
create index if not exists idx_orders_assigned_driver
  on public.orders (assigned_driver_id)
  where assigned_driver_id is not null;

comment on constraint orders_assigned_driver_id_fkey on public.orders is
  'Also what lets PostgREST embed drivers on an orders query.';
