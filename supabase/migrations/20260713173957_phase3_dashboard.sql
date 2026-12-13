-- ============================================================
-- Phase 3 Dashboard Migration
-- Creates the products table (DASH-04)
-- ============================================================

CREATE TABLE IF NOT EXISTS products (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         UUID        NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                TEXT        NOT NULL,
  price               NUMERIC     NOT NULL DEFAULT 0.00,
  in_stock_quantity   INTEGER     NOT NULL DEFAULT 0 CHECK (in_stock_quantity >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_business_id ON products(business_id);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members_see_their_products" ON products
  FOR ALL USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE TRIGGER products_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
