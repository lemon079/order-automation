-- ============================================================
-- Update orders table: add business_id, customer_id FKs
-- and fix assigned_driver_id to reference drivers table
-- ============================================================

-- Add business_id FK (nullable for backward compat with existing data)
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE SET NULL;

-- Add customer_id FK (nullable — populated when customer record created)
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL;

-- Fix assigned_driver_id: drop old FK (was referencing auth.users) and add new FK to drivers
-- Step 1: Drop old constraint if it exists (constraint name may vary)
ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_assigned_driver_id_fkey;

-- Step 2: Add correct FK to drivers table
-- Only add FK if column already exists (from original migration)
-- If column doesn't exist yet, create it
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS assigned_driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL;

-- Add indexes for new columns
CREATE INDEX IF NOT EXISTS idx_orders_business_id         ON orders(business_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id         ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_assigned_driver_id  ON orders(assigned_driver_id);
CREATE INDEX IF NOT EXISTS idx_orders_status              ON orders(status);

-- ============================================================
-- Trigger: auto-maintain drivers.active_order_count
-- Fires when orders.assigned_driver_id or orders.status changes
-- ============================================================

CREATE OR REPLACE FUNCTION sync_driver_active_order_count()
RETURNS TRIGGER AS $$
BEGIN
  -- INSERT event
  IF (TG_OP = 'INSERT') THEN
    IF (NEW.assigned_driver_id IS NOT NULL) THEN
      UPDATE drivers
      SET active_order_count = active_order_count + 1
      WHERE id = NEW.assigned_driver_id;
    END IF;
  
  -- UPDATE event
  ELSIF (TG_OP = 'UPDATE') THEN
    -- Order newly assigned to a driver (driver_id set and status was/is active)
    IF (NEW.assigned_driver_id IS NOT NULL AND OLD.assigned_driver_id IS NULL) THEN
      UPDATE drivers
      SET active_order_count = active_order_count + 1
      WHERE id = NEW.assigned_driver_id;
    END IF;

    -- Order reassigned to a different driver
    IF (NEW.assigned_driver_id IS NOT NULL AND OLD.assigned_driver_id IS NOT NULL
        AND NEW.assigned_driver_id != OLD.assigned_driver_id) THEN
      UPDATE drivers SET active_order_count = GREATEST(active_order_count - 1, 0)
      WHERE id = OLD.assigned_driver_id;
      UPDATE drivers SET active_order_count = active_order_count + 1
      WHERE id = NEW.assigned_driver_id;
    END IF;

    -- Order unassigned from driver
    IF (NEW.assigned_driver_id IS NULL AND OLD.assigned_driver_id IS NOT NULL) THEN
      UPDATE drivers SET active_order_count = GREATEST(active_order_count - 1, 0)
      WHERE id = OLD.assigned_driver_id;
    END IF;

    -- Order status changed to delivered or cancelled — decrement count
    IF (NEW.assigned_driver_id IS NOT NULL
        AND OLD.status NOT IN ('delivered', 'cancelled')
        AND NEW.status IN ('delivered', 'cancelled')) THEN
      UPDATE drivers SET active_order_count = GREATEST(active_order_count - 1, 0)
      WHERE id = NEW.assigned_driver_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER orders_driver_count_sync
  AFTER UPDATE ON orders
  FOR EACH ROW
  WHEN (OLD.assigned_driver_id IS DISTINCT FROM NEW.assigned_driver_id
        OR OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION sync_driver_active_order_count();

CREATE TRIGGER orders_driver_count_on_insert
  AFTER INSERT ON orders
  FOR EACH ROW
  WHEN (NEW.assigned_driver_id IS NOT NULL)
  EXECUTE FUNCTION sync_driver_active_order_count();
