-- Fix: resolve_offer could not write a response after order_offers.response
-- became an enum.
--
-- Migration 20260726120000 converted `response` from TEXT+CHECK to the
-- `offer_response` enum, but this function still assigned its `p_response text`
-- parameter straight into the column. Postgres does not implicitly cast text to
-- an enum in an assignment, so EVERY call failed with:
--   column "response" is of type offer_response but expression is of type text
--
-- That broke the whole dispatch cascade: a driver could not accept or decline an
-- offer, and the pg_cron sweep could not time expired offers out — so offers sat
-- open forever and orders never advanced past `pending`.
--
-- The parameter stays `text` (PostgREST callers send 'accepted'/'declined' as
-- strings); it is validated and cast explicitly instead. Literal assignments
-- elsewhere in the function were always fine — a literal casts to an enum.
create or replace function public.resolve_offer(p_offer_id uuid, p_response text)
returns boolean
language plpgsql
security definer
as $function$
DECLARE
  v_offer RECORD;
  v_order RECORD;
  v_response public.offer_response;
BEGIN
  -- Reject an unknown response up front with a clear message, rather than
  -- letting the cast raise a bare invalid-input-value error.
  IF p_response IS NULL OR p_response NOT IN ('accepted', 'declined', 'timed_out', 'superseded') THEN
    RAISE EXCEPTION 'Invalid offer response "%"', p_response USING errcode = '22023';
  END IF;
  v_response := p_response::public.offer_response;

  -- 1. Fetch offer details
  SELECT * INTO v_offer FROM order_offers WHERE id = p_offer_id;
  IF v_offer IS NULL THEN
    RETURN false;
  END IF;

  -- 2. Idempotency check: if offer already responded to, return false early
  IF v_offer.responded_at IS NOT NULL THEN
    RETURN false;
  END IF;

  -- 3. Stamp the offer response
  UPDATE order_offers
  SET responded_at = now(), response = v_response
  WHERE id = p_offer_id AND responded_at IS NULL;

  -- 4. Fetch associated order
  SELECT * INTO v_order FROM orders WHERE id = v_offer.order_id;
  IF v_order IS NULL THEN
    RETURN false;
  END IF;

  -- If order is already assigned or terminal, stop the cascade
  IF v_order.status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled')
     AND v_response <> 'accepted' THEN
    RETURN true;
  END IF;

  -- 5. Handle response action
  IF v_response = 'accepted' THEN
    IF v_order.status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled') THEN
      UPDATE order_offers SET response = 'superseded' WHERE id = p_offer_id;
      RETURN false;
    END IF;

    UPDATE orders
    SET assigned_driver_id = v_offer.driver_id, status = 'assigned', escalation_reason = NULL
    WHERE id = v_offer.order_id;

    INSERT INTO assignments (order_id, driver_id) VALUES (v_offer.order_id, v_offer.driver_id);

    UPDATE order_offers
    SET responded_at = now(), response = 'superseded'
    WHERE order_id = v_offer.order_id AND id <> p_offer_id AND responded_at IS NULL;

  ELSIF v_response IN ('declined', 'timed_out') THEN
    PERFORM offer_next_driver(v_offer.order_id);
  END IF;

  RETURN true;
END;
$function$;
