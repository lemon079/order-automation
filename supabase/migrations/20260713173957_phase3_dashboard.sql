-- ============================================================
-- Phase 3 Dashboard Migration
-- Creates the products table (DASH-04) and seeds dummy data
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

-- Seed a dummy business if none exists (for development)
INSERT INTO organizations (name)
SELECT 'Dummy Org' WHERE NOT EXISTS (SELECT 1 FROM organizations);

INSERT INTO businesses (organization_id, name, twilio_number, business_type)
SELECT (SELECT id FROM organizations LIMIT 1), 'Dummy Business', 'whatsapp:+1234567890', 'general'
WHERE NOT EXISTS (SELECT 1 FROM businesses);

-- Seed some dummy products
INSERT INTO products (business_id, name, price, in_stock_quantity)
SELECT id, 'Burger', 9.99, 100 FROM businesses LIMIT 1
ON CONFLICT DO NOTHING;

INSERT INTO products (business_id, name, price, in_stock_quantity)
SELECT id, 'Fries', 3.99, 200 FROM businesses LIMIT 1
ON CONFLICT DO NOTHING;

-- Seed some dummy drivers
INSERT INTO drivers (business_id, name, phone_number, whatsapp_number, is_active)
SELECT id, 'Driver Alice', '+15550001111', '+15550001111', true FROM businesses LIMIT 1
ON CONFLICT DO NOTHING;

INSERT INTO drivers (business_id, name, phone_number, whatsapp_number, is_active)
SELECT id, 'Driver Bob', '+15550002222', '+15550002222', true FROM businesses LIMIT 1
ON CONFLICT DO NOTHING;
