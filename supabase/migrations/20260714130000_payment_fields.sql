-- ============================================================
-- Payment fields (simple): COD / JazzCash
-- ============================================================
-- Orders carry how the customer intends to pay and whether it's been paid.
-- The business stores a single JazzCash number that the driver reads out to
-- the customer for online payment (driver tells the number themselves).

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cod'
    CHECK (payment_method IN ('cod', 'jazzcash'));

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'paid'));

ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS jazzcash_number TEXT;

-- Allow org members to UPDATE their own business (previously only SELECT
-- existed). Needed so the owner can save the JazzCash number from Settings.
DROP POLICY IF EXISTS "members_update_their_businesses" ON businesses;
CREATE POLICY "members_update_their_businesses" ON businesses
  FOR UPDATE TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM organization_members
      WHERE user_id = auth.uid()
    )
  );
