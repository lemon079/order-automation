-- Migration: Ranked Offer Cascade for Driver Assignment
-- Creates order_offers table, updates orders.status constraint, and implements offer_next_driver and resolve_offer RPCs.

-- 1. Create order_offers table
CREATE TABLE IF NOT EXISTS order_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  rank INTEGER NOT NULL,
  offered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  response TEXT CHECK (response IN ('accepted', 'declined', 'timed_out', 'superseded'))
);

CREATE INDEX IF NOT EXISTS idx_order_offers_order_id ON order_offers (order_id);
CREATE INDEX IF NOT EXISTS idx_order_offers_expires_unresponded ON order_offers (expires_at) WHERE responded_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_order_offers_open ON order_offers (driver_id) WHERE responded_at IS NULL;

ALTER TABLE order_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_order_offers" ON order_offers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "authenticated_all_order_offers" ON order_offers FOR ALL TO authenticated USING (TRUE);

-- 2. Add escalation_reason to orders & update status check constraint
ALTER TABLE orders ADD COLUMN IF NOT EXISTS escalation_reason TEXT CHECK (escalation_reason IN ('no_active_drivers', 'all_declined'));

DO $$
BEGIN
  ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

ALTER TABLE orders ADD CONSTRAINT orders_status_check 
  CHECK (status IN ('pending', 'confirmed', 'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled', 'needs_attention'));

-- 3. RPC: offer_next_driver(p_order_id)
CREATE OR REPLACE FUNCTION offer_next_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_business_id uuid;
  v_driver_id uuid;
  v_rank integer;
  v_offer_id uuid;
  v_order_status text;
BEGIN
  -- 1. Get order details
  SELECT business_id, status INTO v_business_id, v_order_status FROM orders WHERE id = p_order_id;
  IF v_business_id IS NULL OR v_order_status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled') THEN
    RETURN NULL;
  END IF;

  -- 2. Short-duration advisory lock per business to serialize candidate selection
  PERFORM pg_advisory_xact_lock(hashtext(v_business_id::text));

  -- 3. Check if there are ANY active drivers for this business at all
  IF NOT EXISTS (SELECT 1 FROM drivers WHERE business_id = v_business_id AND is_active = true) THEN
    UPDATE orders 
    SET status = 'needs_attention', escalation_reason = 'no_active_drivers'
    WHERE id = p_order_id AND status IN ('pending', 'needs_attention');
    RETURN NULL;
  END IF;

  -- 4. Calculate next rank
  SELECT COALESCE(MAX(rank), 0) + 1 INTO v_rank FROM order_offers WHERE order_id = p_order_id;

  -- 5. Pass 1: Select active driver who has NOT been offered this order yet
  -- Ordered by (active_order_count + open_offer_count) ASC, created_at ASC
  SELECT d.id INTO v_driver_id
  FROM drivers d
  LEFT JOIN (
    SELECT driver_id, COUNT(*) AS open_offer_count
    FROM order_offers
    WHERE responded_at IS NULL
    GROUP BY driver_id
  ) oo ON oo.driver_id = d.id
  WHERE d.business_id = v_business_id 
    AND d.is_active = true 
    AND d.id NOT IN (
      SELECT driver_id FROM order_offers WHERE order_id = p_order_id
    )
  ORDER BY (d.active_order_count + COALESCE(oo.open_offer_count, 0)) ASC, d.created_at ASC
  LIMIT 1;

  -- 6. Pass 2 (Round 2 Retry): If all active drivers were offered once, do a single additional pass
  -- offering only to drivers whose most recent response for this order was 'timed_out' (skipping 'declined')
  -- and who have been offered less than 2 times for this order.
  IF v_driver_id IS NULL THEN
    SELECT d.id INTO v_driver_id
    FROM drivers d
    JOIN (
      SELECT DISTINCT ON (driver_id) driver_id, response, COUNT(*) OVER(PARTITION BY driver_id) as offer_count
      FROM order_offers
      WHERE order_id = p_order_id
      ORDER BY driver_id, rank DESC
    ) last_offer ON last_offer.driver_id = d.id
    LEFT JOIN (
      SELECT driver_id, COUNT(*) AS open_offer_count
      FROM order_offers
      WHERE responded_at IS NULL
      GROUP BY driver_id
    ) oo ON oo.driver_id = d.id
    WHERE d.business_id = v_business_id 
      AND d.is_active = true
      AND last_offer.response = 'timed_out'
      AND last_offer.offer_count < 2
    ORDER BY (d.active_order_count + COALESCE(oo.open_offer_count, 0)) ASC, d.created_at ASC
    LIMIT 1;
  END IF;

  -- 7. Exhaustion Handling: If no candidate found after Pass 1 & Pass 2
  IF v_driver_id IS NULL THEN
    UPDATE orders 
    SET status = 'needs_attention', escalation_reason = 'all_declined'
    WHERE id = p_order_id AND status IN ('pending', 'needs_attention');
    RETURN NULL;
  END IF;

  -- 8. Insert new order offer (expires in 90 seconds)
  INSERT INTO order_offers (order_id, driver_id, rank, expires_at)
  VALUES (p_order_id, v_driver_id, v_rank, now() + interval '90 seconds')
  RETURNING id INTO v_offer_id;

  RETURN v_offer_id;
END;
$$;

-- 4. RPC: resolve_offer(p_offer_id, p_response)
CREATE OR REPLACE FUNCTION resolve_offer(p_offer_id uuid, p_response text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_offer RECORD;
  v_order RECORD;
BEGIN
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
  SET responded_at = now(), response = p_response 
  WHERE id = p_offer_id AND responded_at IS NULL;

  -- 4. Fetch associated order
  SELECT * INTO v_order FROM orders WHERE id = v_offer.order_id;
  IF v_order IS NULL THEN
    RETURN false;
  END IF;

  -- If order is already in a assigned or terminal state, stop cascade
  IF v_order.status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled') AND p_response != 'accepted' THEN
    RETURN true;
  END IF;

  -- 5. Handle response action
  IF p_response = 'accepted' THEN
    -- Check if order was already assigned or cancelled
    IF v_order.status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled') THEN
      UPDATE order_offers SET response = 'superseded' WHERE id = p_offer_id;
      RETURN false;
    END IF;

    -- Assign order to driver and set status = 'assigned'
    UPDATE orders 
    SET assigned_driver_id = v_offer.driver_id, status = 'assigned', escalation_reason = NULL 
    WHERE id = v_offer.order_id;

    -- Insert assignments audit trail
    INSERT INTO assignments (order_id, driver_id) VALUES (v_offer.order_id, v_offer.driver_id);

    -- Mark any other open offers for this order as superseded
    UPDATE order_offers 
    SET responded_at = now(), response = 'superseded' 
    WHERE order_id = v_offer.order_id AND id != p_offer_id AND responded_at IS NULL;

  ELSIF p_response IN ('declined', 'timed_out') THEN
    -- Automatically advance cascade to next driver candidate
    PERFORM offer_next_driver(v_offer.order_id);
  END IF;

  RETURN true;
END;
$$;

-- 5. Backward compatibility wrap for assign_least_loaded_driver
CREATE OR REPLACE FUNCTION assign_least_loaded_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM offer_next_driver(p_order_id);
  RETURN NULL;
END;
$$;
