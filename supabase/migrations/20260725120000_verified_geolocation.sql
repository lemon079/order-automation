-- ============================================================
-- Verified geolocation for delivery (and pickup) addresses
-- ============================================================
--
-- Context: orders.dropoff_lat / dropoff_lng / pickup_lat / pickup_lng ALREADY
-- exist (see 20260119_create_orders_table.sql) but nothing ever populated them.
-- This migration adds the *provenance* columns that make those coordinates a
-- trustworthy navigation source of truth:
--
--   *_place_id   — the geocoder / Places selection this point came from
--   *_source     — how the point was obtained (whatsapp_pin | geocoded |
--                  manual_pin | text_only)
--   *_precision  — the geocoder location_type (ROOFTOP … APPROXIMATE)
--
-- All columns are NULLABLE: existing rows carry no provenance until the
-- backfill job (scripts/backfill-geolocation.ts) runs, and in-flight orders keep
-- working via the text-search navigation fallback.
--
-- PostGIS is NOT enabled on this project, so we keep the existing separate
-- lat/lng columns rather than a geography(Point,4326) column. Enabling PostGIS
-- later would let us add a generated geography column + a GiST index and do
-- ST_DWithin radius queries (e.g. nearest-driver, delivery-zone checks); that is
-- intentionally out of scope here.

-- ── Drop-off provenance ────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS dropoff_place_id  TEXT,
  ADD COLUMN IF NOT EXISTS dropoff_source    TEXT,
  ADD COLUMN IF NOT EXISTS dropoff_precision TEXT;

-- ── Pickup provenance (pickup navigation has the identical problem) ──
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_place_id  TEXT,
  ADD COLUMN IF NOT EXISTS pickup_source    TEXT,
  ADD COLUMN IF NOT EXISTS pickup_precision TEXT;

-- CHECK constraints for the source enums. Added separately + guarded so the
-- migration is safe to re-run.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_dropoff_source_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_dropoff_source_check
      CHECK (dropoff_source IN ('whatsapp_pin', 'geocoded', 'manual_pin', 'text_only'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_pickup_source_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_pickup_source_check
      CHECK (pickup_source IN ('whatsapp_pin', 'geocoded', 'manual_pin', 'text_only'));
  END IF;
END $$;

-- Partial index to quickly find orders still lacking coordinates (backfill /
-- "unverified" dashboards).
CREATE INDEX IF NOT EXISTS idx_orders_dropoff_uncoordinated
  ON public.orders (created_at DESC)
  WHERE dropoff_lat IS NULL OR dropoff_lng IS NULL;

-- ============================================================
-- Order drafts: carry the resolved drop-off location through review → approval
-- ============================================================
ALTER TABLE public.order_drafts
  ADD COLUMN IF NOT EXISTS dropoff_lat       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dropoff_lng       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dropoff_place_id  TEXT,
  ADD COLUMN IF NOT EXISTS dropoff_source    TEXT,
  ADD COLUMN IF NOT EXISTS dropoff_precision TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_drafts_dropoff_source_check'
  ) THEN
    ALTER TABLE public.order_drafts
      ADD CONSTRAINT order_drafts_dropoff_source_check
      CHECK (dropoff_source IN ('whatsapp_pin', 'geocoded', 'manual_pin', 'text_only'));
  END IF;
END $$;

-- ============================================================
-- Businesses: give the registered pickup address real coordinates (Fix 8)
-- ============================================================
-- `businesses.address` already exists (20260718105057). It had no coordinates,
-- so pickup navigation fell back to the literal "Not Provided" / free-text
-- string. Add structured columns so a business's registered address can seed
-- every order's pickup location.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS address_lat       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS address_lng       DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS address_place_id  TEXT,
  ADD COLUMN IF NOT EXISTS address_precision TEXT;
