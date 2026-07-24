-- Migration: Configure pg_cron schedule for expired offer timeouts
-- Sweeps unresponded order_offers where expires_at < NOW() and resolves them as 'timed_out'.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Remove job if already scheduled
    PERFORM cron.unschedule('sweep-expired-order-offers');
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Schedule cron job to run every minute
    PERFORM cron.schedule(
      'sweep-expired-order-offers',
      '* * * * *',
      $cron$
        DO $$
        DECLARE
          r RECORD;
        BEGIN
          FOR r IN 
            SELECT id FROM order_offers WHERE expires_at < NOW() AND responded_at IS NULL
          LOOP
            PERFORM resolve_offer(r.id, 'timed_out');
          END LOOP;
        END $$;
      $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
