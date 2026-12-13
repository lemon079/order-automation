-- ============================================================================
-- Audit Remediation: Security, Concurrency, Integrity & Performance
--
-- Fully idempotent migration covering:
--   1. Driver revocation columns, phone uniqueness, orders.idempotency_key,
--      whatsapp_inbound_messages deduplication table, products constraints,
--      composite product_batches tenant FK, and single-open-offer uniqueness
--   2. SECURITY DEFINER hardening & RPC privilege lockdown
--   3. Cross-tenant product_batches & stock reservation integrity (Asia/Karachi)
--   4. Concurrency-safe offer cascade (offer_next_driver / resolve_offer)
--   5. Recomputing driver active_order_count trigger (INSERT/UPDATE/DELETE)
--   6. Atomic cancel_order_and_restore_stock RPC
--   7. Direct PostgREST protection (businesses trigger/policy, storage logos,
--      orders & assignments cross-tenant FK checks)
--   8. Analytics hardening & vector retrieval iterative scan + threshold
--   9. Explicit least-privilege table GRANTs, anon REVOKEs & index cleanup
-- ============================================================================

-- ── 1. Schema additions, constraints & deduplication primitives ──────────────

-- Driver revocation & JWT token version invalidation
ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS is_disabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'drivers_business_phone_unique_idx'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
        FROM public.drivers
       GROUP BY business_id, phone_number
      HAVING COUNT(*) > 1
    ) THEN
      CREATE UNIQUE INDEX drivers_business_phone_unique_idx
        ON public.drivers (business_id, phone_number);
    ELSE
      RAISE NOTICE 'Skipping drivers_business_phone_unique_idx: duplicate (business_id, phone_number) rows exist';
    END IF;
  END IF;
END
$do$;

-- Order creation idempotency key
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_business_idempotency_key_idx
  ON public.orders (business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Inbound WhatsApp webhook deduplication (Twilio MessageSid)
CREATE TABLE IF NOT EXISTS public.whatsapp_inbound_messages (
  message_sid text PRIMARY KEY,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  from_phone  text,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_inbound_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.whatsapp_inbound_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_inbound_messages TO service_role;

-- Products integrity: non-negative price & composite unique key for tenant-scoped FKs
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.products'::regclass
       AND conname = 'products_price_non_negative'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_price_non_negative CHECK (price >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.products'::regclass
       AND conname = 'products_id_business_id_key'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_id_business_id_key UNIQUE (id, business_id);
  END IF;
END
$do$;

-- Enforce same-tenant (product_id, business_id) integrity on product_batches
DO $do$
BEGIN
  DELETE FROM public.product_batches pb
  WHERE NOT EXISTS (
    SELECT 1
      FROM public.products p
     WHERE p.id = pb.product_id
       AND p.business_id = pb.business_id
  );

  IF EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.product_batches'::regclass
       AND conname = 'product_batches_product_id_fkey'
  ) THEN
    ALTER TABLE public.product_batches
      DROP CONSTRAINT product_batches_product_id_fkey;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.product_batches'::regclass
       AND conname = 'product_batches_product_id_business_id_fkey'
  ) THEN
    ALTER TABLE public.product_batches
      ADD CONSTRAINT product_batches_product_id_business_id_fkey
      FOREIGN KEY (product_id, business_id)
      REFERENCES public.products (id, business_id)
      ON DELETE CASCADE;
  END IF;
END
$do$;

-- At most one open offer per order; supersede any historical duplicates first
WITH ranked_open AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY order_id
           ORDER BY rank DESC, offered_at DESC, id DESC
         ) AS rn
    FROM public.order_offers
   WHERE responded_at IS NULL
)
UPDATE public.order_offers oo
   SET responded_at = now(),
       response = 'superseded'::public.offer_response
  FROM ranked_open ro
 WHERE oo.id = ro.id
   AND ro.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS order_offers_one_open_per_order
  ON public.order_offers (order_id)
  WHERE responded_at IS NULL;

-- ── 2. SECURITY DEFINER hardening: check_user_in_org ─────────────────────────

CREATE OR REPLACE FUNCTION public.check_user_in_org(org_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM public.organization_members
     WHERE organization_id = org_id
       AND user_id = (SELECT auth.uid())
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.check_user_in_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_user_in_org(uuid) TO authenticated;

DROP POLICY IF EXISTS "members_see_org_members" ON public.organization_members;
CREATE POLICY "members_see_org_members" ON public.organization_members
  FOR SELECT TO authenticated
  USING (public.check_user_in_org(organization_id));

DROP FUNCTION IF EXISTS public.check_user_in_org(uuid, uuid);

-- ── 3. Cross-tenant product_batches & stock reservation integrity ────────────

CREATE OR REPLACE FUNCTION public.sync_product_stock_from_batches()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_product_id uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
  v_product_id := COALESCE(NEW.product_id, OLD.product_id);

  UPDATE public.products p
     SET in_stock_quantity = COALESCE((
           SELECT SUM(b.quantity)
             FROM public.product_batches b
            WHERE b.product_id = p.id
              AND b.business_id = p.business_id
              AND b.expiry_date >= v_today
         ), 0),
         updated_at = now()
   WHERE p.id = v_product_id;

  IF TG_OP = 'UPDATE' AND OLD.product_id IS DISTINCT FROM NEW.product_id THEN
    UPDATE public.products p
       SET in_stock_quantity = COALESCE((
             SELECT SUM(b.quantity)
               FROM public.product_batches b
              WHERE b.product_id = p.id
                AND b.business_id = p.business_id
                AND b.expiry_date >= v_today
           ), 0),
           updated_at = now()
     WHERE p.id = OLD.product_id;
  END IF;

  RETURN NULL;
END;
$fn$;

-- Reconcile existing batch-tracked products to in-date Asia/Karachi stock totals
UPDATE public.products p
   SET in_stock_quantity = COALESCE((
         SELECT SUM(b.quantity)
           FROM public.product_batches b
          WHERE b.product_id = p.id
            AND b.business_id = p.business_id
            AND b.expiry_date >= (now() AT TIME ZONE 'Asia/Karachi')::date
       ), 0)
 WHERE EXISTS (
   SELECT 1
     FROM public.product_batches b
    WHERE b.product_id = p.id
      AND b.business_id = p.business_id
 )
   AND p.in_stock_quantity IS DISTINCT FROM COALESCE((
         SELECT SUM(b.quantity)
           FROM public.product_batches b
          WHERE b.product_id = p.id
            AND b.business_id = p.business_id
            AND b.expiry_date >= (now() AT TIME ZONE 'Asia/Karachi')::date
       ), 0);

CREATE OR REPLACE FUNCTION public.reserve_stock(
  p_business_id uuid,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  r             record;
  b             record;
  v_updated     integer;
  v_name        text;
  v_available   integer;
  v_remaining   integer;
  v_take        integer;
  v_has_batches boolean;
  v_expired     integer;
  v_today       date := (now() AT TIME ZONE 'Asia/Karachi')::date;
  v_alloc       jsonb := '[]'::jsonb;
BEGIN
  IF p_business_id IS NULL THEN
    RAISE EXCEPTION 'business_id is required' USING ERRCODE = '22023';
  END IF;

  IF p_items IS NOT NULL AND jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  FOR r IN
    SELECT (e ->> 'product_id')::uuid AS product_id,
           SUM((NULLIF(e ->> 'quantity', ''))::integer) AS quantity,
           MIN((NULLIF(e ->> 'quantity', ''))::integer) AS min_quantity,
           BOOL_OR(NULLIF(e ->> 'quantity', '') IS NULL) AS has_null_quantity
      FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) e
     WHERE NULLIF(e ->> 'product_id', '') IS NOT NULL
     GROUP BY 1
     ORDER BY 1
  LOOP
    IF r.has_null_quantity
       OR r.min_quantity IS NULL
       OR r.min_quantity <= 0
       OR r.quantity IS NULL
       OR r.quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product %', r.product_id
        USING ERRCODE = '22023';
    END IF;

    -- Lock the parent product row in stable product_id order before checking
    -- batches or mutating stock so concurrent orders serialize cleanly.
    SELECT name
      INTO v_name
      FROM public.products
     WHERE id = r.product_id
       AND business_id = p_business_id
       FOR UPDATE;

    IF v_name IS NULL THEN
      RAISE EXCEPTION 'Product % does not belong to this business', r.product_id
        USING ERRCODE = 'P0002';
    END IF;

    SELECT EXISTS (
      SELECT 1
        FROM public.product_batches
       WHERE product_id = r.product_id
         AND business_id = p_business_id
    ) INTO v_has_batches;

    IF NOT v_has_batches THEN
      UPDATE public.products
         SET in_stock_quantity = in_stock_quantity - r.quantity,
             updated_at = now()
       WHERE id = r.product_id
         AND business_id = p_business_id
         AND in_stock_quantity >= r.quantity;

      GET DIAGNOSTICS v_updated = ROW_COUNT;

      IF v_updated = 0 THEN
        SELECT in_stock_quantity
          INTO v_available
          FROM public.products
         WHERE id = r.product_id
           AND business_id = p_business_id;

        RAISE EXCEPTION 'Insufficient stock for "%": requested %, available %',
          v_name, r.quantity, COALESCE(v_available, 0)
          USING ERRCODE = 'P0001';
      END IF;

      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object(
        'product_id', r.product_id,
        'batch_id',   NULL,
        'quantity',   r.quantity
      ));
      CONTINUE;
    END IF;

    v_remaining := r.quantity;

    FOR b IN
      SELECT id, batch_number, expiry_date, quantity
        FROM public.product_batches
       WHERE product_id = r.product_id
         AND business_id = p_business_id
         AND quantity > 0
         AND expiry_date >= v_today
       ORDER BY expiry_date ASC, id ASC
       FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;

      v_take := LEAST(v_remaining, b.quantity);

      UPDATE public.product_batches
         SET quantity = quantity - v_take,
             updated_at = now()
       WHERE id = b.id
         AND business_id = p_business_id;

      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object(
        'product_id',   r.product_id,
        'batch_id',     b.id,
        'batch_number', b.batch_number,
        'expiry_date',  b.expiry_date,
        'quantity',     v_take
      ));

      v_remaining := v_remaining - v_take;
    END LOOP;

    IF v_remaining > 0 THEN
      SELECT COALESCE(SUM(quantity), 0)
        INTO v_expired
        FROM public.product_batches
       WHERE product_id = r.product_id
         AND business_id = p_business_id
         AND expiry_date < v_today
         AND quantity > 0;

      IF v_expired > 0 THEN
        RAISE EXCEPTION
          'Insufficient in-date stock for "%": short by %, with % expired unit(s) on hand',
          v_name, v_remaining, v_expired
          USING ERRCODE = 'P0001';
      END IF;

      RAISE EXCEPTION 'Insufficient stock for "%": requested %, short by %',
        v_name, r.quantity, v_remaining
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  RETURN v_alloc;
END;
$fn$;

REVOKE ALL ON FUNCTION public.reserve_stock(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_stock(uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.restore_stock(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_stock(uuid, jsonb) TO service_role;

-- ── 4. Offer cascade concurrency, atomicity & RPC lockdown ───────────────────

CREATE OR REPLACE FUNCTION public.offer_next_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_business_id        uuid;
  v_order_status       public.order_status;
  v_assigned_driver_id uuid;
  v_driver_id          uuid;
  v_rank               integer;
  v_offer_id           uuid;
BEGIN
  SELECT business_id
    INTO v_business_id
    FROM public.orders
   WHERE id = p_order_id;

  IF v_business_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Consistent lock order across offer_next_driver and resolve_offer:
  -- business advisory lock first, then orders row FOR UPDATE.
  PERFORM pg_advisory_xact_lock(hashtext(v_business_id::text));

  SELECT business_id, status, assigned_driver_id
    INTO v_business_id, v_order_status, v_assigned_driver_id
    FROM public.orders
   WHERE id = p_order_id
     FOR UPDATE;

  IF NOT FOUND
     OR v_business_id IS NULL
     OR v_assigned_driver_id IS NOT NULL
     OR v_order_status NOT IN (
       'pending'::public.order_status,
       'confirmed'::public.order_status,
       'needs_attention'::public.order_status
     ) THEN
    RETURN NULL;
  END IF;

  -- Do not issue a second concurrent open offer for the same order.
  IF EXISTS (
    SELECT 1
      FROM public.order_offers
     WHERE order_id = p_order_id
       AND responded_at IS NULL
  ) THEN
    RETURN NULL;
  END IF;

  -- Check if there are any active, non-disabled drivers for this business.
  IF NOT EXISTS (
    SELECT 1
      FROM public.drivers
     WHERE business_id = v_business_id
       AND is_active = true
       AND is_disabled = false
  ) THEN
    UPDATE public.orders
       SET status = 'needs_attention'::public.order_status,
           escalation_reason = 'no_active_drivers'::public.escalation_reason
     WHERE id = p_order_id
       AND assigned_driver_id IS NULL
       AND status IN (
         'pending'::public.order_status,
         'confirmed'::public.order_status,
         'needs_attention'::public.order_status
       );
    RETURN NULL;
  END IF;

  SELECT COALESCE(MAX(rank), 0) + 1
    INTO v_rank
    FROM public.order_offers
   WHERE order_id = p_order_id;

  -- Pass 1: active, non-disabled driver not yet offered this order.
  SELECT d.id
    INTO v_driver_id
    FROM public.drivers d
    LEFT JOIN (
      SELECT driver_id, COUNT(*) AS open_offer_count
        FROM public.order_offers
       WHERE responded_at IS NULL
       GROUP BY driver_id
    ) oo ON oo.driver_id = d.id
   WHERE d.business_id = v_business_id
     AND d.is_active = true
     AND d.is_disabled = false
     AND NOT EXISTS (
       SELECT 1
         FROM public.order_offers prior
        WHERE prior.order_id = p_order_id
          AND prior.driver_id = d.id
     )
   ORDER BY (d.active_order_count + COALESCE(oo.open_offer_count, 0)) ASC, d.created_at ASC
   LIMIT 1;

  -- Pass 2: single retry for drivers whose last offer timed out (< 2 offers).
  IF v_driver_id IS NULL THEN
    SELECT d.id
      INTO v_driver_id
      FROM public.drivers d
      JOIN (
        SELECT DISTINCT ON (driver_id)
               driver_id,
               response,
               COUNT(*) OVER (PARTITION BY driver_id) AS offer_count
          FROM public.order_offers
         WHERE order_id = p_order_id
         ORDER BY driver_id, rank DESC
      ) last_offer ON last_offer.driver_id = d.id
      LEFT JOIN (
        SELECT driver_id, COUNT(*) AS open_offer_count
          FROM public.order_offers
         WHERE responded_at IS NULL
         GROUP BY driver_id
      ) oo ON oo.driver_id = d.id
     WHERE d.business_id = v_business_id
       AND d.is_active = true
       AND d.is_disabled = false
       AND last_offer.response = 'timed_out'::public.offer_response
       AND last_offer.offer_count < 2
     ORDER BY (d.active_order_count + COALESCE(oo.open_offer_count, 0)) ASC, d.created_at ASC
     LIMIT 1;
  END IF;

  IF v_driver_id IS NULL THEN
    UPDATE public.orders
       SET status = 'needs_attention'::public.order_status,
           escalation_reason = 'all_declined'::public.escalation_reason
     WHERE id = p_order_id
       AND assigned_driver_id IS NULL
       AND status IN (
         'pending'::public.order_status,
         'confirmed'::public.order_status,
         'needs_attention'::public.order_status
       );
    RETURN NULL;
  END IF;

  INSERT INTO public.order_offers (order_id, driver_id, rank, expires_at)
  VALUES (p_order_id, v_driver_id, v_rank, now() + interval '90 seconds')
  RETURNING id INTO v_offer_id;

  RETURN v_offer_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.resolve_offer(p_offer_id uuid, p_response text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_order_id    uuid;
  v_business_id uuid;
  v_offer       record;
  v_order       record;
  v_response    public.offer_response;
BEGIN
  IF p_response IS NULL OR p_response NOT IN ('accepted', 'declined', 'timed_out', 'superseded') THEN
    RAISE EXCEPTION 'Invalid offer response "%"', p_response USING ERRCODE = '22023';
  END IF;
  v_response := p_response::public.offer_response;

  SELECT order_id
    INTO v_order_id
    FROM public.order_offers
   WHERE id = p_offer_id;

  IF v_order_id IS NULL THEN
    RETURN false;
  END IF;

  -- Acquire business advisory lock before orders FOR UPDATE so resolve_offer
  -- and offer_next_driver always lock in the same order.
  SELECT business_id
    INTO v_business_id
    FROM public.orders
   WHERE id = v_order_id;

  IF v_business_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_business_id::text));
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id = v_order_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Atomically claim the open offer.
  UPDATE public.order_offers
     SET responded_at = now(),
         response = v_response
   WHERE id = p_offer_id
     AND responded_at IS NULL
   RETURNING * INTO v_offer;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_response = 'accepted'::public.offer_response THEN
    -- Reject late acceptance of an expired offer and advance the cascade.
    IF v_offer.expires_at < now() THEN
      UPDATE public.order_offers
         SET response = 'timed_out'::public.offer_response
       WHERE id = p_offer_id;

      IF v_order.status IN (
           'pending'::public.order_status,
           'confirmed'::public.order_status,
           'needs_attention'::public.order_status
         )
         AND v_order.assigned_driver_id IS NULL THEN
        PERFORM public.offer_next_driver(v_order_id);
      END IF;

      RETURN false;
    END IF;

    UPDATE public.orders
       SET assigned_driver_id = v_offer.driver_id,
           status = 'assigned'::public.order_status,
           escalation_reason = NULL
     WHERE id = v_order_id
       AND status IN (
         'pending'::public.order_status,
         'confirmed'::public.order_status,
         'needs_attention'::public.order_status
       )
       AND assigned_driver_id IS NULL;

    IF NOT FOUND THEN
      UPDATE public.order_offers
         SET response = 'superseded'::public.offer_response
       WHERE id = p_offer_id;
      RETURN false;
    END IF;

    INSERT INTO public.assignments (order_id, driver_id)
    VALUES (v_order_id, v_offer.driver_id);

    UPDATE public.order_offers
       SET responded_at = now(),
           response = 'superseded'::public.offer_response
     WHERE order_id = v_order_id
       AND id <> p_offer_id
       AND responded_at IS NULL;

    RETURN true;

  ELSIF v_response IN ('declined'::public.offer_response, 'timed_out'::public.offer_response) THEN
    IF v_order.status IN (
         'pending'::public.order_status,
         'confirmed'::public.order_status,
         'needs_attention'::public.order_status
       )
       AND v_order.assigned_driver_id IS NULL THEN
      PERFORM public.offer_next_driver(v_order_id);
    END IF;
  END IF;

  RETURN true;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.assign_least_loaded_driver(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM public.offer_next_driver(p_order_id);
  RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.offer_next_driver(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.offer_next_driver(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.resolve_offer(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_offer(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.assign_least_loaded_driver(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_least_loaded_driver(uuid) TO service_role;

-- ── 5. Driver active_order_count trigger (INSERT/UPDATE/DELETE) & backfill ───

CREATE OR REPLACE FUNCTION public.sync_driver_active_order_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_old_driver_id uuid;
  v_new_driver_id uuid;
  v_first_id      uuid;
  v_second_id     uuid;
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.assigned_driver_id IS NOT DISTINCT FROM NEW.assigned_driver_id
     AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_old_driver_id := OLD.assigned_driver_id;
    v_new_driver_id := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    v_old_driver_id := NULL;
    v_new_driver_id := NEW.assigned_driver_id;
  ELSE
    v_old_driver_id := OLD.assigned_driver_id;
    v_new_driver_id := NEW.assigned_driver_id;
  END IF;

  IF v_old_driver_id IS NOT NULL
     AND v_new_driver_id IS NOT NULL
     AND v_old_driver_id <> v_new_driver_id THEN
    -- Update in deterministic UUID order to prevent deadlocks on swaps.
    IF v_old_driver_id < v_new_driver_id THEN
      v_first_id  := v_old_driver_id;
      v_second_id := v_new_driver_id;
    ELSE
      v_first_id  := v_new_driver_id;
      v_second_id := v_old_driver_id;
    END IF;
  ELSE
    v_first_id  := COALESCE(v_new_driver_id, v_old_driver_id);
    v_second_id := NULL;
  END IF;

  IF v_first_id IS NOT NULL THEN
    UPDATE public.drivers d
       SET active_order_count = (
             SELECT COUNT(*)::integer
               FROM public.orders o
              WHERE o.assigned_driver_id = v_first_id
                AND o.status NOT IN ('delivered'::public.order_status, 'cancelled'::public.order_status)
           )
     WHERE d.id = v_first_id;
  END IF;

  IF v_second_id IS NOT NULL THEN
    UPDATE public.drivers d
       SET active_order_count = (
             SELECT COUNT(*)::integer
               FROM public.orders o
              WHERE o.assigned_driver_id = v_second_id
                AND o.status NOT IN ('delivered'::public.order_status, 'cancelled'::public.order_status)
           )
     WHERE d.id = v_second_id;
  END IF;

  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS orders_driver_count_on_insert ON public.orders;
DROP TRIGGER IF EXISTS orders_driver_count_sync ON public.orders;

CREATE TRIGGER orders_driver_count_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_driver_active_order_count();

-- One-time idempotent backfill to reconcile existing driver active_order_count
UPDATE public.drivers d
   SET active_order_count = counts.cnt
  FROM (
    SELECT d2.id AS driver_id,
           COUNT(o.id)::integer AS cnt
      FROM public.drivers d2
      LEFT JOIN public.orders o
        ON o.assigned_driver_id = d2.id
       AND o.status NOT IN ('delivered'::public.order_status, 'cancelled'::public.order_status)
     GROUP BY d2.id
  ) counts
 WHERE d.id = counts.driver_id
   AND d.active_order_count IS DISTINCT FROM counts.cnt;

-- ── 6. Atomic order cancellation & stock restoration RPC ─────────────────────

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(
  p_order_id uuid,
  p_business_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_order      record;
  v_allocation jsonb := '[]'::jsonb;
BEGIN
  IF p_order_id IS NULL OR p_business_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT id, status, items
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
     AND business_id = p_business_id
     FOR UPDATE;

  IF NOT FOUND
     OR v_order.status IN ('delivered'::public.order_status, 'cancelled'::public.order_status) THEN
    RETURN false;
  END IF;

  UPDATE public.orders
     SET status = 'cancelled'::public.order_status
   WHERE id = p_order_id
     AND business_id = p_business_id;

  UPDATE public.order_offers
     SET responded_at = now(),
         response = 'superseded'::public.offer_response
   WHERE order_id = p_order_id
     AND responded_at IS NULL;

  -- Rebuild a deduplicated stock allocation from orders.items:
  --   * Batch-tracked products attach the whole product-level batch list to
  --     every line sharing that product_id, so take each product's batches once
  --     and deduplicate by batch_id.
  --   * Non-batch-tracked products sum quantities across all lines for the same
  --     product_id (excluding any product_id already restored via batches).
  WITH raw_items AS (
    SELECT item, ord
      FROM jsonb_array_elements(
             CASE
               WHEN jsonb_typeof(v_order.items) = 'array' THEN v_order.items
               ELSE '[]'::jsonb
             END
           ) WITH ORDINALITY AS t(item, ord)
     WHERE jsonb_typeof(item) = 'object'
  ),
  batch_items AS (
    SELECT DISTINCT ON (COALESCE(NULLIF(item ->> 'product_id', ''), ord::text))
           NULLIF(item ->> 'product_id', '') AS product_id,
           item -> 'batches' AS batches
      FROM raw_items
     WHERE jsonb_typeof(item -> 'batches') = 'array'
       AND jsonb_array_length(item -> 'batches') > 0
     ORDER BY COALESCE(NULLIF(item ->> 'product_id', ''), ord::text), ord
  ),
  batch_entries AS (
    SELECT DISTINCT ON (NULLIF(b ->> 'batch_id', ''))
           COALESCE(NULLIF(b ->> 'product_id', ''), bi.product_id) AS product_id,
           NULLIF(b ->> 'batch_id', '') AS batch_id,
           CASE
             WHEN COALESCE(b ->> 'quantity', '') ~ '^[0-9]+$'
               THEN (b ->> 'quantity')::integer
             ELSE 0
           END AS quantity
      FROM batch_items bi
      CROSS JOIN LATERAL jsonb_array_elements(bi.batches) WITH ORDINALITY AS bt(b, b_ord)
     WHERE jsonb_typeof(b) = 'object'
       AND NULLIF(b ->> 'batch_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND CASE
             WHEN COALESCE(b ->> 'quantity', '') ~ '^[0-9]+$'
               THEN (b ->> 'quantity')::integer
             ELSE 0
           END > 0
     ORDER BY NULLIF(b ->> 'batch_id', ''), b_ord
  ),
  product_entries AS (
    SELECT NULLIF(ri.item ->> 'product_id', '') AS product_id,
           NULL::text AS batch_id,
           SUM(
             CASE
               WHEN COALESCE(ri.item ->> 'quantity', '') ~ '^[0-9]+$'
                 THEN (ri.item ->> 'quantity')::integer
               ELSE 0
             END
           )::integer AS quantity
      FROM raw_items ri
     WHERE NULLIF(ri.item ->> 'product_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND (
         ri.item -> 'batches' IS NULL
         OR jsonb_typeof(ri.item -> 'batches') <> 'array'
         OR jsonb_array_length(ri.item -> 'batches') = 0
       )
       AND CASE
             WHEN COALESCE(ri.item ->> 'quantity', '') ~ '^[0-9]+$'
               THEN (ri.item ->> 'quantity')::integer
             ELSE 0
           END > 0
       AND NOT EXISTS (
         SELECT 1
           FROM batch_entries be
          WHERE be.product_id = NULLIF(ri.item ->> 'product_id', '')
       )
     GROUP BY 1
  ),
  combined AS (
    SELECT product_id, batch_id, quantity FROM batch_entries
    UNION ALL
    SELECT product_id, batch_id, quantity FROM product_entries
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_id', product_id,
        'batch_id',   batch_id,
        'quantity',   quantity
      )
    ),
    '[]'::jsonb
  )
    INTO v_allocation
    FROM combined;

  IF jsonb_array_length(v_allocation) > 0 THEN
    PERFORM public.restore_stock(p_business_id, v_allocation);
  END IF;

  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.cancel_order_and_restore_stock(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(uuid, uuid) TO service_role;

-- ── 7. Direct PostgREST protection & storage hardening ───────────────────────

-- Restrict businesses UPDATE policy to org owners & admins
DROP POLICY IF EXISTS "members_update_their_businesses" ON public.businesses;
CREATE POLICY "members_update_their_businesses" ON public.businesses
  FOR UPDATE TO authenticated
  USING (
    organization_id IN (
      SELECT om.organization_id
        FROM public.organization_members om
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
    )
  )
  WITH CHECK (
    organization_id IN (
      SELECT om.organization_id
        FROM public.organization_members om
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
    )
  );

-- Block direct client mutations to protected business columns (and forged phone_verified on INSERT)
CREATE OR REPLACE FUNCTION public.guard_businesses_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_jwt_role text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.phone_verified, false) = false THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.phone_verified IS NOT DISTINCT FROM OLD.phone_verified
     AND NEW.twilio_number IS NOT DISTINCT FROM OLD.twilio_number
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;

  v_jwt_role := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), auth.role());

  IF v_jwt_role = 'service_role'
     OR current_user IN ('service_role', 'postgres', 'supabase_admin')
     OR EXISTS (
       SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper
     ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Cannot modify protected business columns (phone_verified, twilio_number, organization_id)'
    USING ERRCODE = '42501';
END;
$fn$;

DROP TRIGGER IF EXISTS guard_businesses_protected_columns ON public.businesses;
CREATE TRIGGER guard_businesses_protected_columns
  BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_businesses_protected_columns();

-- Harden business-logos storage write policies: exact path + owner/admin role
DROP POLICY IF EXISTS "members upload their business logo" ON storage.objects;
CREATE POLICY "members upload their business logo"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'business-logos'
    AND EXISTS (
      SELECT 1
        FROM public.businesses b
        JOIN public.organization_members om
          ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
         AND objects.name = b.id::text || '/logo.webp'
    )
  );

DROP POLICY IF EXISTS "members replace their business logo" ON storage.objects;
CREATE POLICY "members replace their business logo"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'business-logos'
    AND EXISTS (
      SELECT 1
        FROM public.businesses b
        JOIN public.organization_members om
          ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
         AND objects.name = b.id::text || '/logo.webp'
    )
  )
  WITH CHECK (
    bucket_id = 'business-logos'
    AND EXISTS (
      SELECT 1
        FROM public.businesses b
        JOIN public.organization_members om
          ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
         AND objects.name = b.id::text || '/logo.webp'
    )
  );

DROP POLICY IF EXISTS "members delete their business logo" ON storage.objects;
CREATE POLICY "members delete their business logo"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'business-logos'
    AND EXISTS (
      SELECT 1
        FROM public.businesses b
        JOIN public.organization_members om
          ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
         AND om.role IN ('owner'::public.org_member_role, 'admin'::public.org_member_role)
         AND objects.name = b.id::text || '/logo.webp'
    )
  );

-- Tighten orders INSERT/UPDATE policies to verify same-business driver & customer
DROP POLICY IF EXISTS "members_insert_their_orders" ON public.orders;
CREATE POLICY "members_insert_their_orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    business_id IN (
      SELECT b.id
        FROM public.businesses b
        JOIN public.organization_members om ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
    )
    AND (
      assigned_driver_id IS NULL
      OR EXISTS (
        SELECT 1
          FROM public.drivers d
         WHERE d.id = orders.assigned_driver_id
           AND d.business_id = orders.business_id
      )
    )
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1
          FROM public.customers c
         WHERE c.id = orders.customer_id
           AND c.business_id = orders.business_id
      )
    )
  );

DROP POLICY IF EXISTS "members_update_their_orders" ON public.orders;
CREATE POLICY "members_update_their_orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (
    business_id IN (
      SELECT b.id
        FROM public.businesses b
        JOIN public.organization_members om ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    business_id IN (
      SELECT b.id
        FROM public.businesses b
        JOIN public.organization_members om ON om.organization_id = b.organization_id
       WHERE om.user_id = (SELECT auth.uid())
    )
    AND (
      assigned_driver_id IS NULL
      OR EXISTS (
        SELECT 1
          FROM public.drivers d
         WHERE d.id = orders.assigned_driver_id
           AND d.business_id = orders.business_id
      )
    )
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1
          FROM public.customers c
         WHERE c.id = orders.customer_id
           AND c.business_id = orders.business_id
      )
    )
  );

-- Tighten assignments INSERT/UPDATE policies to verify driver belongs to order's business
DROP POLICY IF EXISTS "members_insert_their_assignments" ON public.assignments;
CREATE POLICY "members_insert_their_assignments" ON public.assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.orders o
        JOIN public.businesses b ON b.id = o.business_id
        JOIN public.organization_members om ON om.organization_id = b.organization_id
        JOIN public.drivers d ON d.id = assignments.driver_id AND d.business_id = o.business_id
       WHERE o.id = assignments.order_id
         AND om.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "members_update_their_assignments" ON public.assignments;
CREATE POLICY "members_update_their_assignments" ON public.assignments
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.orders o
        JOIN public.businesses b ON b.id = o.business_id
        JOIN public.organization_members om ON om.organization_id = b.organization_id
       WHERE o.id = assignments.order_id
         AND om.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.orders o
        JOIN public.businesses b ON b.id = o.business_id
        JOIN public.organization_members om ON om.organization_id = b.organization_id
        JOIN public.drivers d ON d.id = assignments.driver_id AND d.business_id = o.business_id
       WHERE o.id = assignments.order_id
         AND om.user_id = (SELECT auth.uid())
    )
  );

-- ── 8. Analytics & knowledge vector retrieval fixes ──────────────────────────

CREATE OR REPLACE FUNCTION public.stage_stats(vals double precision[])
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $fn$
  SELECT CASE
    WHEN vals IS NULL OR cardinality(vals) = 0
      THEN jsonb_build_object('n', 0, 'median', NULL, 'p90', NULL)
    ELSE jsonb_build_object(
      'n',      cardinality(vals),
      'median', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY v) FROM unnest(vals) v),
      'p90',    (SELECT percentile_cont(0.9) WITHIN GROUP (ORDER BY v) FROM unnest(vals) v)
    )
  END;
$fn$;

REVOKE ALL ON FUNCTION public.stage_stats(double precision[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stage_stats(double precision[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_business_analytics(
  p_business_id uuid,
  p_from        timestamptz,
  p_to          timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_result jsonb;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN
    RAISE EXCEPTION 'Invalid analytics date range: p_to must be greater than p_from'
      USING ERRCODE = '22023';
  END IF;

  IF p_to - p_from > interval '366 days' THEN
    RAISE EXCEPTION 'Analytics date range cannot exceed 366 days'
      USING ERRCODE = '22023';
  END IF;

  WITH
  base_orders AS (
    SELECT
      ord.id,
      ord.created_at,
      ord.status,
      ord.escalation_reason,
      ord.total_amount,
      ord.delivery_fee,
      ord.payment_method,
      ord.items
    FROM public.orders ord
    WHERE ord.business_id = p_business_id
      AND ord.created_at >= p_from
      AND ord.created_at <  p_to
  ),
  offers AS (
    SELECT f.*
      FROM public.order_offers f
      JOIN base_orders bo ON bo.id = f.order_id
  ),
  offer_agg AS (
    SELECT
      order_id,
      MIN(offered_at) AS first_offered_at,
      MIN(rank) FILTER (WHERE response = 'accepted'::public.offer_response) AS accepted_rank,
      COUNT(*) AS offer_count
    FROM offers
    GROUP BY order_id
  ),
  assignment_agg AS (
    SELECT
      a.order_id,
      MIN(a.assigned_at) AS assigned_at,
      MIN(a.picked_up_at) AS picked_up_at,
      MIN(a.delivered_at) AS delivered_at
    FROM public.assignments a
    JOIN base_orders bo ON bo.id = a.order_id
    GROUP BY a.order_id
  ),
  o AS (
    SELECT
      bo.id,
      bo.created_at,
      bo.status,
      bo.escalation_reason,
      bo.total_amount,
      bo.delivery_fee,
      bo.payment_method,
      bo.items,
      oa.first_offered_at,
      aa.assigned_at,
      aa.picked_up_at,
      aa.delivered_at,
      oa.accepted_rank,
      COALESCE(oa.offer_count, 0) AS offer_count
    FROM base_orders bo
    LEFT JOIN offer_agg oa ON oa.order_id = bo.id
    LEFT JOIN assignment_agg aa ON aa.order_id = bo.id
  ),
  funnel AS (
    SELECT jsonb_build_object(
      'placed',           COUNT(*),
      'auto_dispatched',  COUNT(*) FILTER (WHERE offer_count > 0),
      'accepted',         COUNT(*) FILTER (WHERE assigned_at IS NOT NULL),
      'delivered',        COUNT(*) FILTER (WHERE status = 'delivered'::public.order_status),
      'cancelled',        COUNT(*) FILTER (WHERE status = 'cancelled'::public.order_status),
      'needs_attention',  COUNT(*) FILTER (WHERE status = 'needs_attention'::public.order_status),
      'escalated',        COUNT(*) FILTER (WHERE escalation_reason IS NOT NULL),
      'straight_through', COUNT(*) FILTER (
                            WHERE status = 'delivered'::public.order_status
                              AND escalation_reason IS NULL
                              AND accepted_rank = 1
                          )
    ) AS j
    FROM o
  ),
  escalation_reasons AS (
    SELECT COALESCE(
      jsonb_agg(jsonb_build_object('reason', reason, 'count', n) ORDER BY n DESC),
      '[]'::jsonb
    ) AS j
    FROM (
      SELECT escalation_reason::text AS reason, COUNT(*) AS n
        FROM o
       WHERE escalation_reason IS NOT NULL
       GROUP BY escalation_reason
    ) r
  ),
  durations AS (
    SELECT
      EXTRACT(EPOCH FROM (first_offered_at - created_at))  AS to_offer,
      EXTRACT(EPOCH FROM (assigned_at - first_offered_at)) AS to_accept,
      EXTRACT(EPOCH FROM (picked_up_at - assigned_at))     AS to_pickup,
      EXTRACT(EPOCH FROM (delivered_at - picked_up_at))    AS to_deliver,
      EXTRACT(EPOCH FROM (delivered_at - created_at))      AS end_to_end
    FROM o
  ),
  timings AS (
    SELECT jsonb_build_object(
      'placed_to_offered',   public.stage_stats(array_agg(to_offer)   FILTER (WHERE to_offer   >= 0)),
      'offered_to_accepted', public.stage_stats(array_agg(to_accept)  FILTER (WHERE to_accept  >= 0)),
      'accepted_to_pickup',  public.stage_stats(array_agg(to_pickup)  FILTER (WHERE to_pickup  >= 0)),
      'pickup_to_delivered', public.stage_stats(array_agg(to_deliver) FILTER (WHERE to_deliver >= 0)),
      'end_to_end',          public.stage_stats(array_agg(end_to_end) FILTER (WHERE end_to_end >= 0))
    ) AS j
    FROM durations
  ),
  dispatch AS (
    SELECT jsonb_build_object(
      'offers_sent', COUNT(*),
      'accepted',    COUNT(*) FILTER (WHERE response = 'accepted'::public.offer_response),
      'declined',    COUNT(*) FILTER (WHERE response = 'declined'::public.offer_response),
      'timed_out',   COUNT(*) FILTER (WHERE response = 'timed_out'::public.offer_response),
      'superseded',  COUNT(*) FILTER (WHERE response = 'superseded'::public.offer_response),
      'pending',     COUNT(*) FILTER (WHERE response IS NULL),
      'acceptance_rate', CASE
        WHEN COUNT(*) FILTER (WHERE response IN ('accepted'::public.offer_response, 'declined'::public.offer_response)) = 0 THEN NULL
        ELSE ROUND(
          COUNT(*) FILTER (WHERE response = 'accepted'::public.offer_response)::numeric
          / COUNT(*) FILTER (WHERE response IN ('accepted'::public.offer_response, 'declined'::public.offer_response)) * 100,
          1
        )
      END,
      'response_rate', CASE
        WHEN COUNT(*) = 0 THEN NULL
        ELSE ROUND(
          COUNT(*) FILTER (WHERE response IN ('accepted'::public.offer_response, 'declined'::public.offer_response))::numeric
          / COUNT(*) * 100,
          1
        )
      END,
      'median_response_seconds', percentile_cont(0.5) WITHIN GROUP (
        ORDER BY EXTRACT(EPOCH FROM (responded_at - offered_at))
      ) FILTER (WHERE responded_at IS NOT NULL)
    ) AS j
    FROM offers
  ),
  depth_histogram AS (
    SELECT COALESCE(
      jsonb_agg(jsonb_build_object('rank', rnk, 'count', n) ORDER BY rnk),
      '[]'::jsonb
    ) AS j
    FROM (
      SELECT accepted_rank AS rnk, COUNT(*) AS n
        FROM o
       WHERE accepted_rank IS NOT NULL
       GROUP BY accepted_rank
    ) h
  ),
  daily AS (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'date',      to_char(d.day::date, 'YYYY-MM-DD'),
          'orders',    COALESCE(x.orders, 0),
          'delivered', COALESCE(x.delivered, 0),
          'revenue',   COALESCE(x.revenue, 0)
        ) ORDER BY d.day
      ),
      '[]'::jsonb
    ) AS j
    FROM generate_series(
      (p_from AT TIME ZONE 'Asia/Karachi')::date,
      ((p_to - interval '1 microsecond') AT TIME ZONE 'Asia/Karachi')::date,
      interval '1 day'
    ) d(day)
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE 'Asia/Karachi')::date AS day,
             COUNT(*) AS orders,
             COUNT(*) FILTER (WHERE status = 'delivered'::public.order_status) AS delivered,
             COALESCE(SUM(total_amount) FILTER (WHERE status = 'delivered'::public.order_status), 0) AS revenue
        FROM o
       GROUP BY 1
    ) x ON x.day = d.day::date
  ),
  payment_split AS (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object('method', method, 'count', n, 'amount', amt)
        ORDER BY n DESC
      ),
      '[]'::jsonb
    ) AS j
    FROM (
      SELECT payment_method::text AS method,
             COUNT(*) AS n,
             COALESCE(SUM(total_amount), 0) AS amt
        FROM o
       WHERE status <> 'cancelled'::public.order_status
       GROUP BY payment_method
    ) p
  ),
  top_products AS (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object('name', name, 'quantity', qty, 'revenue', rev)
        ORDER BY qty DESC
      ),
      '[]'::jsonb
    ) AS j
    FROM (
      SELECT item ->> 'name' AS name,
             SUM(
               CASE
                 WHEN btrim(COALESCE(item ->> 'quantity', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                   THEN (btrim(item ->> 'quantity'))::numeric
                 ELSE 0
               END
             ) AS qty,
             SUM(
               (CASE
                 WHEN btrim(COALESCE(item ->> 'quantity', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                   THEN (btrim(item ->> 'quantity'))::numeric
                 ELSE 0
               END)
               *
               (CASE
                 WHEN btrim(COALESCE(item ->> 'price', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                   THEN (btrim(item ->> 'price'))::numeric
                 ELSE 0
               END)
             ) AS rev
        FROM o
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END
        ) AS item
       WHERE o.status <> 'cancelled'::public.order_status
         AND jsonb_typeof(item) = 'object'
         AND item ->> 'name' IS NOT NULL
       GROUP BY item ->> 'name'
       ORDER BY qty DESC
       LIMIT 10
    ) t
  ),
  volume AS (
    SELECT jsonb_build_object(
      'orders',          (SELECT COUNT(*) FROM o),
      'revenue',         (SELECT COALESCE(SUM(total_amount), 0) FROM o WHERE status = 'delivered'::public.order_status),
      'delivery_fees',   (SELECT COALESCE(SUM(delivery_fee), 0) FROM o WHERE status = 'delivered'::public.order_status),
      'avg_order_value', (SELECT ROUND(AVG(total_amount), 2) FROM o WHERE status = 'delivered'::public.order_status),
      'daily',           (SELECT j FROM daily),
      'payment_split',   (SELECT j FROM payment_split),
      'top_products',    (SELECT j FROM top_products)
    ) AS j
  )
  SELECT jsonb_build_object(
    'range',    jsonb_build_object('from', p_from, 'to', p_to),
    'funnel',   (SELECT j FROM funnel) || jsonb_build_object(
                  'escalation_reasons', (SELECT j FROM escalation_reasons)),
    'timings',  (SELECT j FROM timings),
    'dispatch', (SELECT j FROM dispatch) || jsonb_build_object(
                  'depth_histogram', (SELECT j FROM depth_histogram)),
    'volume',   (SELECT j FROM volume)
  )
  INTO v_result;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_business_analytics(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_business_analytics(uuid, timestamptz, timestamptz) TO authenticated, service_role;

-- Knowledge vector search: drop 3-arg overload to avoid ambiguity, enable
-- relaxed_order iterative HNSW scan when supported, and apply similarity floor.
DROP FUNCTION IF EXISTS public.match_business_knowledge(uuid, vector, int);

CREATE OR REPLACE FUNCTION public.match_business_knowledge(
  p_business_id     uuid,
  p_query_embedding vector(768),
  p_match_count     int DEFAULT 4,
  p_min_similarity  double precision DEFAULT 0.45
)
RETURNS TABLE (id uuid, title text, content text, similarity double precision)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $fn$
BEGIN
  BEGIN
    SET LOCAL hnsw.iterative_scan = 'relaxed_order';
  EXCEPTION
    WHEN undefined_object OR invalid_parameter_value THEN
      NULL;
  END;

  RETURN QUERY
  SELECT bk.id,
         bk.title,
         bk.content,
         (1 - (bk.embedding <=> p_query_embedding))::double precision AS similarity
    FROM public.business_knowledge bk
   WHERE bk.business_id = p_business_id
     AND bk.embedding IS NOT NULL
     AND (1 - (bk.embedding <=> p_query_embedding)) >= p_min_similarity
   ORDER BY bk.embedding <=> p_query_embedding
   LIMIT GREATEST(COALESCE(p_match_count, 4), 0);
END;
$fn$;

REVOKE ALL ON FUNCTION public.match_business_knowledge(uuid, vector, int, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_business_knowledge(uuid, vector, int, double precision) TO authenticated, service_role;

-- ── 9. Explicit least-privilege table GRANTs & pin_hash protection ───────────

-- Hide drivers.pin_hash from authenticated; revoke all anon table access
REVOKE ALL ON TABLE public.drivers FROM anon, authenticated;
GRANT SELECT (
  id,
  business_id,
  name,
  phone_number,
  whatsapp_number,
  is_active,
  is_disabled,
  token_version,
  active_order_count,
  created_at,
  updated_at
) ON TABLE public.drivers TO authenticated;

-- Explicit least-privilege grants matching RLS policies
REVOKE ALL ON TABLE public.orders FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.orders TO authenticated;

REVOKE ALL ON TABLE public.businesses FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.businesses TO authenticated;

REVOKE ALL ON TABLE public.customers FROM anon, authenticated;
GRANT SELECT ON TABLE public.customers TO authenticated;

REVOKE ALL ON TABLE public.assignments FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.assignments TO authenticated;

REVOKE ALL ON TABLE public.products FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;

-- Revoke unnecessary anon grants on orgs & orders sequence
REVOKE ALL ON TABLE public.organizations FROM anon;
REVOKE ALL ON TABLE public.organization_members FROM anon;
REVOKE ALL ON SEQUENCE public.orders_order_number_seq FROM anon;
GRANT USAGE, SELECT ON SEQUENCE public.orders_order_number_seq TO authenticated, service_role;

-- ── 10. Redundant index cleanup & missing composite indexes ──────────────────

DROP INDEX IF EXISTS public.idx_orders_order_number;
DROP INDEX IF EXISTS public.idx_orders_business_id;
DROP INDEX IF EXISTS public.idx_orders_assigned_driver_id;
DROP INDEX IF EXISTS public.idx_businesses_twilio_number;
DROP INDEX IF EXISTS public.idx_org_members_org_id;
DROP INDEX IF EXISTS public.idx_customers_business_id;
DROP INDEX IF EXISTS public.idx_drivers_business_id;
DROP INDEX IF EXISTS public.support_requests_callback_idx;

CREATE INDEX IF NOT EXISTS idx_orders_business_customer_phone
  ON public.orders (business_id, customer_phone);
CREATE INDEX IF NOT EXISTS idx_products_business_name
  ON public.products (business_id, name);
CREATE INDEX IF NOT EXISTS idx_business_knowledge_business_updated
  ON public.business_knowledge (business_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_org_members_user_org
  ON public.organization_members (user_id, organization_id);
CREATE INDEX IF NOT EXISTS idx_order_offers_order_rank_desc
  ON public.order_offers (order_id, rank DESC);

-- ── 11. Orphan cleanup, trigger function hardening & shared rate-limit store ─

DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;

DO $do$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = 'update_updated_at_column'
       AND p.pronargs = 0
  ) THEN
    ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;
  END IF;
END
$do$;

REVOKE ALL ON FUNCTION public.sync_product_stock_from_batches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_driver_active_order_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_businesses_protected_columns() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  bucket_key        text PRIMARY KEY,
  attempts          integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.is_rate_limited(
  p_bucket_key     text,
  p_limit          integer,
  p_window_seconds integer DEFAULT 900
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_rec record;
BEGIN
  SELECT attempts, window_started_at
    INTO v_rec
    FROM public.auth_rate_limits
   WHERE bucket_key = p_bucket_key;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF now() - v_rec.window_started_at > make_interval(secs => GREATEST(p_window_seconds, 1)) THEN
    DELETE FROM public.auth_rate_limits WHERE bucket_key = p_bucket_key;
    RETURN false;
  END IF;

  RETURN v_rec.attempts >= GREATEST(p_limit, 1);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.record_rate_limit_attempt(
  p_bucket_key     text,
  p_window_seconds integer DEFAULT 900
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_attempts integer;
  v_window   interval := make_interval(secs => GREATEST(p_window_seconds, 1));
BEGIN
  INSERT INTO public.auth_rate_limits (bucket_key, attempts, window_started_at)
  VALUES (p_bucket_key, 1, now())
  ON CONFLICT (bucket_key) DO UPDATE
    SET attempts = CASE
          WHEN now() - public.auth_rate_limits.window_started_at > v_window THEN 1
          ELSE public.auth_rate_limits.attempts + 1
        END,
        window_started_at = CASE
          WHEN now() - public.auth_rate_limits.window_started_at > v_window THEN now()
          ELSE public.auth_rate_limits.window_started_at
        END
  RETURNING attempts INTO v_attempts;

  RETURN v_attempts;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.clear_rate_limit(p_bucket_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
  DELETE FROM public.auth_rate_limits WHERE bucket_key = p_bucket_key;
$fn$;

REVOKE ALL ON FUNCTION public.is_rate_limited(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_rate_limited(text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.record_rate_limit_attempt(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_rate_limit_attempt(text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.clear_rate_limit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clear_rate_limit(text) TO service_role;
