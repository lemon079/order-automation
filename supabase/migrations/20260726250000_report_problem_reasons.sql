-- Reporting a delivery problem should depend on WHAT went wrong.
--
-- Until now every reason did the same thing: unassign, back to `pending`, and
-- immediately re-offer to the next driver. That is right for exactly one of
-- them. A wrong address re-offered simply sends the next driver to the same
-- wrong place; an unreachable customer will be unreachable for them too. Only
-- "the driver cannot do it today" is a driver-side problem where another driver
-- genuinely solves it.
--
-- These values let an order park on `needs_attention` with the actual cause,
-- instead of ping-ponging around the fleet until the cascade exhausts.
alter type public.escalation_reason add value if not exists 'wrong_address';
alter type public.escalation_reason add value if not exists 'customer_unreachable';
alter type public.escalation_reason add value if not exists 'customer_refused';
