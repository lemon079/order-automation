-- ============================================================
-- Businesses (one per organization, linked to Twilio number)
-- ============================================================

CREATE TABLE IF NOT EXISTS businesses (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            TEXT        NOT NULL,
  twilio_number   TEXT        NOT NULL UNIQUE,  -- e.g., "whatsapp:+14155238886"
  business_type   TEXT        NOT NULL DEFAULT 'general'
                    CHECK (business_type IN ('general', 'pharmacy', 'food', 'grocery')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_businesses_org_id        ON businesses(organization_id);
CREATE INDEX IF NOT EXISTS idx_businesses_twilio_number ON businesses(twilio_number);

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members_see_their_businesses" ON businesses
  FOR SELECT USING (
    organization_id IN (
      SELECT organization_id FROM organization_members
      WHERE user_id = auth.uid()
    )
  );

-- ============================================================
-- Customers (one per business, keyed by phone)
-- ============================================================

CREATE TABLE IF NOT EXISTS customers (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    UUID        NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  phone_number   TEXT        NOT NULL,
  name           TEXT,
  order_count    INTEGER     NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, phone_number)
);

CREATE INDEX IF NOT EXISTS idx_customers_business_id   ON customers(business_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone_number  ON customers(phone_number);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members_see_their_customers" ON customers
  FOR SELECT USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

-- ============================================================
-- Drivers (delivery drivers per business)
-- ============================================================

CREATE TABLE IF NOT EXISTS drivers (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         UUID        NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                TEXT        NOT NULL,
  phone_number        TEXT        NOT NULL,
  whatsapp_number     TEXT        NOT NULL,
  pin_hash            TEXT,         -- bcrypt hash of 4-digit PIN
  is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
  active_order_count  INTEGER     NOT NULL DEFAULT 0 CHECK (active_order_count >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drivers_business_id ON drivers(business_id);
CREATE INDEX IF NOT EXISTS idx_drivers_active      ON drivers(business_id, is_active, active_order_count);

ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members_see_their_drivers" ON drivers
  FOR SELECT USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

-- Trigger: auto-update updated_at on businesses, customers, drivers
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER businesses_updated_at  BEFORE UPDATE ON businesses  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER customers_updated_at   BEFORE UPDATE ON customers   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER drivers_updated_at     BEFORE UPDATE ON drivers     FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
