-- ============================================================
-- Hybrid product schema: keep core columns, add flexible metadata
-- ============================================================
-- Core columns (id, business_id, name, price, in_stock_quantity) stay fixed.
-- Business-type-specific attributes (e.g. pharmacy dosage, restaurant spice
-- level) live in a JSONB `metadata` bag so each business type can carry its own
-- fields without schema changes.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ------------------------------------------------------------
-- business_type: relax the original CHECK so onboarding's values
-- ('restaurant', 'other'/custom) are valid alongside the legacy set.
-- Onboarding stores a free-form type, so we keep it as free text.
-- ------------------------------------------------------------
ALTER TABLE businesses DROP CONSTRAINT IF EXISTS businesses_business_type_check;
