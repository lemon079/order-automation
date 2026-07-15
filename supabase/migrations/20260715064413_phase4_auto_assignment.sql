-- Migration: Auto-Assignment RPC
-- Provides an advisory-locked, race-condition-safe way to assign the least loaded driver
-- to a newly finalized order.

CREATE OR REPLACE FUNCTION assign_least_loaded_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_business_id uuid;
  v_driver_id uuid;
  v_updated_id uuid;
BEGIN
  -- 1. Read the order's business_id; if missing, RETURN NULL.
  SELECT business_id INTO v_business_id FROM orders WHERE id = p_order_id;
  IF v_business_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- 2. Serialize per business to prevent concurrent finalize operations from assigning the same driver
  PERFORM pg_advisory_xact_lock(hashtext(v_business_id::text));

  -- 3. Select the target driver with the fewest active orders
  SELECT id INTO v_driver_id 
  FROM drivers 
  WHERE business_id = v_business_id AND is_active = true 
  ORDER BY active_order_count ASC, created_at ASC 
  LIMIT 1;

  -- 4. If no driver found, RETURN NULL (order stays 'pending')
  IF v_driver_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- 5. Update order, ensuring it isn't already assigned
  UPDATE orders 
  SET assigned_driver_id = v_driver_id, status = 'assigned' 
  WHERE id = p_order_id AND assigned_driver_id IS NULL 
  RETURNING id INTO v_updated_id;

  -- 6. If the update didn't touch anything, the order was already assigned. 
  -- Do NOT write an assignments row or falsely succeed.
  IF v_updated_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- 7. Insert the assignments audit row
  INSERT INTO assignments (order_id, driver_id) VALUES (p_order_id, v_driver_id);

  -- 8. Return the assigned driver id
  RETURN v_driver_id;
END;
$$;
