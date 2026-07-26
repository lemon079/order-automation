-- ============================================================================
-- Business analytics
--
-- One RPC returning the whole analytics payload as a single jsonb document.
-- The alternative — fetching order rows into Next.js and aggregating in JS —
-- degrades linearly with order volume and ships data the page never displays.
-- Aggregating in Postgres keeps it to one round trip regardless of range.
--
-- Timing metrics report MEDIAN and P90, never the mean. One delivery that sat
-- for three hours drags an average far enough to hide that the typical delivery
-- was fine; the median says what usually happens and p90 says how bad the tail
-- gets. Both are needed before claiming anything about the system's behaviour.
--
-- The lifecycle timestamps live on `assignments` (assigned_at / picked_up_at /
-- delivered_at), not on `orders`, so every duration below joins through it.
-- ============================================================================

-- Median/p90 over a duration sample, plus the sample size so the UI can refuse
-- to draw conclusions from three data points. Defined first: the analytics
-- function calls it.
create or replace function public.stage_stats(vals double precision[])
returns jsonb
language sql
immutable
set search_path = public
as $fn$
  select case
    when vals is null or cardinality(vals) = 0
      then jsonb_build_object('n', 0, 'median', null, 'p90', null)
    else jsonb_build_object(
      'n',      cardinality(vals),
      'median', (select percentile_cont(0.5) within group (order by v) from unnest(vals) v),
      'p90',    (select percentile_cont(0.9) within group (order by v) from unnest(vals) v)
    )
  end;
$fn$;

create or replace function public.get_business_analytics(
  p_business_id uuid,
  p_from        timestamptz,
  p_to          timestamptz
)
returns jsonb
language sql
stable
security invoker           -- run as the caller so RLS still decides visibility
set search_path = public
as $fn$
with
-- Orders in range, decorated with the lifecycle facts every section needs.
-- One pass; the correlated subqueries below all hit indexed foreign keys.
o as (
  select
    ord.id,
    ord.created_at,
    ord.status,
    ord.escalation_reason,
    ord.total_amount,
    ord.delivery_fee,
    ord.payment_method,
    ord.items,
    (select min(f.offered_at)   from order_offers f where f.order_id = ord.id) as first_offered_at,
    (select min(a.assigned_at)  from assignments  a where a.order_id = ord.id) as assigned_at,
    (select min(a.picked_up_at) from assignments  a where a.order_id = ord.id) as picked_up_at,
    (select min(a.delivered_at) from assignments  a where a.order_id = ord.id) as delivered_at,
    (select min(f.rank)         from order_offers f
       where f.order_id = ord.id and f.response = 'accepted')                  as accepted_rank,
    (select count(*)            from order_offers f where f.order_id = ord.id) as offer_count
  from orders ord
  where ord.business_id = p_business_id
    and ord.created_at >= p_from
    and ord.created_at <  p_to
),

-- ── ① Automation funnel ─────────────────────────────────────────────────────
-- The headline claim: how far an order gets without a human touching it.
-- `straight_through` is deliberately strict — delivered, never escalated, and
-- taken by the first driver asked. Anything softer would flatter the system.
funnel as (
  select jsonb_build_object(
    'placed',           count(*),
    'auto_dispatched',  count(*) filter (where offer_count > 0),
    'accepted',         count(*) filter (where assigned_at is not null),
    'delivered',        count(*) filter (where status = 'delivered'),
    'cancelled',        count(*) filter (where status = 'cancelled'),
    'needs_attention',  count(*) filter (where status = 'needs_attention'),
    'escalated',        count(*) filter (where escalation_reason is not null),
    'straight_through', count(*) filter (
                          where status = 'delivered'
                            and escalation_reason is null
                            and accepted_rank = 1
                        )
  ) as j
  from o
),
escalation_reasons as (
  select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', n) order by n desc),
                  '[]'::jsonb) as j
  from (
    select escalation_reason::text as reason, count(*) as n
    from o where escalation_reason is not null
    group by escalation_reason
  ) r
),

-- ── ② Time-to-X, median + p90 per stage ─────────────────────────────────────
-- Seconds. Each stage counts only the orders that actually reached it, so a
-- stalled order cannot silently inflate a later stage's sample.
durations as (
  select
    extract(epoch from (first_offered_at - created_at))  as to_offer,
    extract(epoch from (assigned_at - first_offered_at)) as to_accept,
    extract(epoch from (picked_up_at - assigned_at))     as to_pickup,
    extract(epoch from (delivered_at - picked_up_at))    as to_deliver,
    extract(epoch from (delivered_at - created_at))      as end_to_end
  from o
),
timings as (
  select jsonb_build_object(
    'placed_to_offered',   stage_stats(array_agg(to_offer)   filter (where to_offer   >= 0)),
    'offered_to_accepted', stage_stats(array_agg(to_accept)  filter (where to_accept  >= 0)),
    'accepted_to_pickup',  stage_stats(array_agg(to_pickup)  filter (where to_pickup  >= 0)),
    'pickup_to_delivered', stage_stats(array_agg(to_deliver) filter (where to_deliver >= 0)),
    'end_to_end',          stage_stats(array_agg(end_to_end) filter (where end_to_end >= 0))
  ) as j
  from durations
),

-- ── ③ Dispatch health ───────────────────────────────────────────────────────
-- Does the ranked-offer cascade work? If most accepted offers land at rank 1,
-- the ranking is asking the right driver first.
offers as (
  select f.* from order_offers f join o on o.id = f.order_id
),
dispatch as (
  select jsonb_build_object(
    'offers_sent', count(*),
    'accepted',    count(*) filter (where response = 'accepted'),
    'declined',    count(*) filter (where response = 'declined'),
    'timed_out',   count(*) filter (where response = 'timed_out'),
    'superseded',  count(*) filter (where response = 'superseded'),
    'pending',     count(*) filter (where response is null),
    -- Share of *answered* offers that were taken. Timeouts are excluded here on
    -- purpose: an ignored offer says nothing about willingness to accept.
    'acceptance_rate', case
      when count(*) filter (where response in ('accepted','declined')) = 0 then null
      else round(count(*) filter (where response = 'accepted')::numeric
                 / count(*) filter (where response in ('accepted','declined')) * 100, 1)
    end,
    -- Share of all offers a driver answered at all, rather than letting lapse.
    -- A low number means drivers are not seeing the app in time.
    'response_rate', case
      when count(*) = 0 then null
      else round(count(*) filter (where response in ('accepted','declined'))::numeric
                 / count(*) * 100, 1)
    end,
    'median_response_seconds', percentile_cont(0.5) within group (
      order by extract(epoch from (responded_at - offered_at))
    ) filter (where responded_at is not null)
  ) as j
  from offers
),
depth_histogram as (
  select coalesce(jsonb_agg(jsonb_build_object('rank', rnk, 'count', n) order by rnk),
                  '[]'::jsonb) as j
  from (select accepted_rank as rnk, count(*) as n
        from o where accepted_rank is not null group by accepted_rank) h
),

-- ── ④ Volume + revenue ──────────────────────────────────────────────────────
-- `daily` is gap-filled so a quiet day plots as zero rather than the line
-- jumping the gap and implying continuous activity.
daily as (
  select coalesce(jsonb_agg(jsonb_build_object(
           'date',      to_char(d.day, 'YYYY-MM-DD'),
           'orders',    coalesce(x.orders, 0),
           'delivered', coalesce(x.delivered, 0),
           'revenue',   coalesce(x.revenue, 0)
         ) order by d.day), '[]'::jsonb) as j
  from generate_series(p_from::date, (p_to - interval '1 day')::date, interval '1 day') d(day)
  left join (
    select created_at::date as day,
           count(*) as orders,
           count(*) filter (where status = 'delivered') as delivered,
           coalesce(sum(total_amount) filter (where status = 'delivered'), 0) as revenue
    from o group by 1
  ) x on x.day = d.day
),
payment_split as (
  select coalesce(jsonb_agg(jsonb_build_object('method', method, 'count', n, 'amount', amt)
                            order by n desc), '[]'::jsonb) as j
  from (select payment_method::text as method, count(*) as n,
               coalesce(sum(total_amount), 0) as amt
        from o group by payment_method) p
),
-- Top products come out of the orders.items JSON snapshot rather than a join to
-- `products`, so a renamed or deleted product still reports under the name it
-- was actually sold as.
top_products as (
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', qty, 'revenue', rev)
                            order by qty desc), '[]'::jsonb) as j
  from (
    select item->>'name' as name,
           sum(coalesce((item->>'quantity')::numeric, 0)) as qty,
           sum(coalesce((item->>'quantity')::numeric, 0)
               * coalesce((item->>'price')::numeric, 0))  as rev
    from o
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end
    ) as item
    where item->>'name' is not null
    group by item->>'name'
    order by qty desc
    limit 10
  ) t
),
volume as (
  select jsonb_build_object(
    'orders',        (select count(*) from o),
    'revenue',       (select coalesce(sum(total_amount), 0) from o where status = 'delivered'),
    'delivery_fees', (select coalesce(sum(delivery_fee), 0) from o where status = 'delivered'),
    'avg_order_value', (select round(avg(total_amount), 2) from o where status = 'delivered'),
    'daily',         (select j from daily),
    'payment_split', (select j from payment_split),
    'top_products',  (select j from top_products)
  ) as j
)
select jsonb_build_object(
  'range',    jsonb_build_object('from', p_from, 'to', p_to),
  'funnel',   (select j from funnel) || jsonb_build_object(
                'escalation_reasons', (select j from escalation_reasons)),
  'timings',  (select j from timings),
  'dispatch', (select j from dispatch) || jsonb_build_object(
                'depth_histogram', (select j from depth_histogram)),
  'volume',   (select j from volume)
);
$fn$;

grant execute on function public.stage_stats(double precision[]) to authenticated;
grant execute on function public.get_business_analytics(uuid, timestamptz, timestamptz) to authenticated;

comment on function public.get_business_analytics is
  'Single-round-trip analytics payload for one business over a date range. '
  'Timing metrics are median/p90, not mean, so one stalled delivery cannot '
  'hide a healthy typical case. Runs security invoker so RLS still applies.';
