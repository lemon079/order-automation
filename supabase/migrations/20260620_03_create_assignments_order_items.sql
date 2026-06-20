-- ============================================================
-- Order Items (structured line items per order)
-- ============================================================
-- Note: orders.items JSONB column remains for backward compat.
-- order_items is the normalized version used by drafts.ts approveDraft().

CREATE TABLE IF NOT EXISTS order_items (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID        NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_name   TEXT        NOT NULL,
  quantity    INTEGER     NOT NULL CHECK (quantity > 0),
  weight      NUMERIC,
  unit_notes  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_order_items" ON order_items
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "authenticated_insert_order_items" ON order_items
  FOR INSERT TO authenticated WITH CHECK (TRUE);

-- ============================================================
-- Assignments (audit log of driver assignments per order)
-- ============================================================

CREATE TABLE IF NOT EXISTS assignments (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID        NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  driver_id    UUID        NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_assignments_order_id  ON assignments(order_id);
CREATE INDEX IF NOT EXISTS idx_assignments_driver_id ON assignments(driver_id);

ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_assignments" ON assignments
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "authenticated_insert_assignments" ON assignments
  FOR INSERT TO authenticated WITH CHECK (TRUE);
CREATE POLICY "authenticated_update_assignments" ON assignments
  FOR UPDATE TO authenticated USING (TRUE);
