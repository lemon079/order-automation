-- Scope tenant-isolated RLS policies to member businesses (replaces globally permissive policies)

DROP POLICY IF EXISTS "Allow authenticated users to read orders" ON orders;
DROP POLICY IF EXISTS "Allow authenticated users to create orders" ON orders;
DROP POLICY IF EXISTS "Allow authenticated users to update orders" ON orders;
DROP POLICY IF EXISTS "authenticated_read_drafts" ON order_drafts;
DROP POLICY IF EXISTS "authenticated_update_drafts" ON order_drafts;
DROP POLICY IF EXISTS "authenticated_read_transcripts" ON call_transcripts;
DROP POLICY IF EXISTS "authenticated_read_order_items" ON order_items;
DROP POLICY IF EXISTS "authenticated_insert_order_items" ON order_items;
DROP POLICY IF EXISTS "authenticated_read_assignments" ON assignments;
DROP POLICY IF EXISTS "authenticated_insert_assignments" ON assignments;
DROP POLICY IF EXISTS "authenticated_update_assignments" ON assignments;

CREATE POLICY "members_read_their_orders" ON orders
  FOR SELECT TO authenticated
  USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_insert_their_orders" ON orders
  FOR INSERT TO authenticated
  WITH CHECK (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_update_their_orders" ON orders
  FOR UPDATE TO authenticated
  USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_read_their_drafts" ON order_drafts
  FOR SELECT TO authenticated
  USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_update_their_drafts" ON order_drafts
  FOR UPDATE TO authenticated
  USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_read_their_transcripts" ON call_transcripts
  FOR SELECT TO authenticated
  USING (
    business_id IN (
      SELECT b.id FROM businesses b
      JOIN organization_members om ON om.organization_id = b.organization_id
      WHERE om.user_id = auth.uid()
    )
  );

CREATE POLICY "members_read_their_order_items" ON order_items
  FOR SELECT TO authenticated
  USING (
    order_id IN (
      SELECT o.id FROM orders o
      WHERE o.business_id IN (
        SELECT b.id FROM businesses b
        JOIN organization_members om ON om.organization_id = b.organization_id
        WHERE om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "members_insert_their_order_items" ON order_items
  FOR INSERT TO authenticated
  WITH CHECK (
    order_id IN (
      SELECT o.id FROM orders o
      WHERE o.business_id IN (
        SELECT b.id FROM businesses b
        JOIN organization_members om ON om.organization_id = b.organization_id
        WHERE om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "members_read_their_assignments" ON assignments
  FOR SELECT TO authenticated
  USING (
    order_id IN (
      SELECT o.id FROM orders o
      WHERE o.business_id IN (
        SELECT b.id FROM businesses b
        JOIN organization_members om ON om.organization_id = b.organization_id
        WHERE om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "members_insert_their_assignments" ON assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    order_id IN (
      SELECT o.id FROM orders o
      WHERE o.business_id IN (
        SELECT b.id FROM businesses b
        JOIN organization_members om ON om.organization_id = b.organization_id
        WHERE om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "members_update_their_assignments" ON assignments
  FOR UPDATE TO authenticated
  USING (
    order_id IN (
      SELECT o.id FROM orders o
      WHERE o.business_id IN (
        SELECT b.id FROM businesses b
        JOIN organization_members om ON om.organization_id = b.organization_id
        WHERE om.user_id = auth.uid()
      )
    )
  );
