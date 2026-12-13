-- Fix: the expired-offer sweep was never actually scheduled.
--
-- 20260725010000 tried to register it, but the job body was dollar-quoted with
-- `$cron$ ... DO $$ ... $$ ... $cron$` while the surrounding block was itself a
-- `DO $$ ... $$`. The inner `$$` closed the outer block, so the statement never
-- registered — and because the whole thing was wrapped in
-- `EXCEPTION WHEN OTHERS THEN NULL`, the failure was swallowed and the migration
-- reported success. `cron.job` was empty while pg_cron sat installed.
--
-- Consequence: expired offers were never resolved as 'timed_out', so the ranked
-- cascade never advanced past the first driver and orders sat on `pending`
-- indefinitely.
--
-- This version uses distinct dollar-quote tags and does NOT hide errors: if the
-- schedule cannot be created, the migration fails loudly instead of pretending.

-- Idempotent: guard against environments where pg_cron is not installed.
do $outer$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'sweep-expired-order-offers') then
      perform cron.unschedule('sweep-expired-order-offers');
    end if;

    perform cron.schedule(
      'sweep-expired-order-offers',
      '* * * * *',
      $job$
      do $sweep$
      declare r record;
      begin
        for r in
          select id from public.order_offers
           where expires_at < now() and responded_at is null
        loop
          perform public.resolve_offer(r.id, 'timed_out');
        end loop;
      end
      $sweep$;
      $job$
    );

    -- Prove it landed. A silently-absent cron job is exactly the failure this
    -- migration exists to correct, so refuse to "succeed" without one.
    if not exists (
      select 1 from cron.job
       where jobname = 'sweep-expired-order-offers' and active
    ) then
      raise exception 'sweep-expired-order-offers was not scheduled';
    end if;
  end if;
end
$outer$;
