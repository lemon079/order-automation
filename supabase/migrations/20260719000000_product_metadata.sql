-- ============================================================
-- Hybrid product schema: keep core columns, add flexible metadata
-- ============================================================
-- Core columns (id, business_id, name, price, in_stock_quantity) stay fixed.
-- Business-type-specific attributes (e.g. pharmacy dosage, restaurant spice
-- level) live in a JSONB `metadata` bag so each business type can carry its own
-- fields without schema changes.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- GIN index for fast filtering and querying on JSONB metadata fields
CREATE INDEX IF NOT EXISTS idx_products_metadata ON products USING gin (metadata);

-- ------------------------------------------------------------
-- business_type: relax the original CHECK constraint so onboarding values
-- ('restaurant', 'pharmacy', or custom 'other' types) are valid.
-- Onboarding stores a free-form type, so we keep business_type as flexible text.
-- ------------------------------------------------------------
ALTER TABLE businesses DROP CONSTRAINT IF EXISTS businesses_business_type_check;
