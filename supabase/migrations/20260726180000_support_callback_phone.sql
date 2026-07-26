-- A support request now records the number the customer wants to be CALLED on,
-- separately from the WhatsApp number they happened to message from.
--
-- Those are not always the same: people message from a shared or family phone,
-- from a second SIM, or simply want the callback on a landline. Support staff
-- ring `callback_phone`; `customer_phone` stays the conversation's origin, which
-- is still what links the request back to the WhatsApp thread and to the
-- customer's active order.
alter table public.support_requests
  add column if not exists callback_phone text;

comment on column public.support_requests.callback_phone is
  'E.164 number the customer asked support to call back on. Collected by the agent before escalating.';
comment on column public.support_requests.customer_phone is
  'The WhatsApp number the conversation came from (origin), not necessarily the callback number.';

-- Existing rows predate the question, so the best guess is the number they wrote
-- in from — which is exactly what support would have called anyway.
update public.support_requests
   set callback_phone = customer_phone
 where callback_phone is null;

-- Open requests are worked newest-first off the Support page.
create index if not exists support_requests_callback_idx
  on public.support_requests (business_id, status, created_at desc)
  where status = 'open';
