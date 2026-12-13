// ============================================================
// One-off backfill: geocode existing orders (and business addresses) that have
// no coordinates. Run manually, NEVER inline in request handling.
//
//   node scripts/backfill-geolocation.mjs            # apply
//   node scripts/backfill-geolocation.mjs --dry-run  # preview only
//   node scripts/backfill-geolocation.mjs --limit=50 # cap rows per table
//
// Low-precision (APPROXIMATE) or unresolvable results are written WITH their
// precision but flagged — the UI trust badge (driven by dropoff_source /
// dropoff_precision) surfaces them as "unverified" rather than the job silently
// trusting them. The flagging rule mirrors classifyGeocodeForBackfill() in
// @repo/shared/geo, which is unit-tested.
// ============================================================

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;
const geocodeKey =
  process.env.GOOGLE_MAPS_API_KEY ||
  process.env.GOOGLE_GEOCODING_API_KEY ||
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in .env.local');
  process.exit(1);
}
if (!geocodeKey) {
  console.error(
    'No geocoding key (GOOGLE_MAPS_API_KEY). Set one before running the backfill.',
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const limitArg = args.find((a) => a.startsWith('--limit='));
const LIMIT = limitArg ? parseInt(limitArg.split('=')[1], 10) : 500;

const supabase = createClient(supabaseUrl, supabaseKey);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizePrecision(raw) {
  return ['ROOFTOP', 'RANGE_INTERPOLATED', 'GEOMETRIC_CENTER', 'APPROXIMATE'].includes(raw)
    ? raw
    : 'APPROXIMATE';
}

async function geocode(address) {
  const q = (address || '').trim();
  if (!q || q.toLowerCase() === 'not provided') return null;
  const url =
    'https://maps.googleapis.com/maps/api/geocode/json' +
    `?address=${encodeURIComponent(q)}&region=pk&key=${encodeURIComponent(geocodeKey)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 'OK' || !data.results?.length) return null;
    const top = data.results[0];
    const loc = top.geometry?.location;
    if (!loc) return null;
    return {
      lat: loc.lat,
      lng: loc.lng,
      placeId: top.place_id ?? null,
      precision: normalizePrecision(top.geometry?.location_type),
    };
  } catch {
    return null;
  }
}

/** Mirror of classifyGeocodeForBackfill() in @repo/shared/geo. */
function classify(geo) {
  if (!geo) {
    return { lat: null, lng: null, placeId: null, source: 'text_only', precision: null, needsReview: true };
  }
  const needsReview = geo.precision === 'APPROXIMATE';
  return {
    lat: geo.lat,
    lng: geo.lng,
    placeId: geo.placeId,
    source: 'geocoded',
    precision: geo.precision,
    needsReview,
  };
}

async function backfillBusinesses() {
  const { data, error } = await supabase
    .from('businesses')
    .select('id, name, address, address_lat')
    .not('address', 'is', null)
    .is('address_lat', null)
    .limit(LIMIT);

  if (error) {
    console.error('[businesses] fetch error:', error.message);
    return;
  }
  console.log(`[businesses] ${data.length} without coordinates`);

  let updated = 0;
  let flagged = 0;
  for (const biz of data) {
    const geo = await geocode(biz.address);
    const c = classify(geo);
    if (c.needsReview) flagged++;
    console.log(
      `  ${biz.name}: ${c.lat != null ? `${c.lat},${c.lng} (${c.precision})` : 'UNRESOLVED'}${c.needsReview ? ' ⚠ review' : ''}`,
    );
    if (!DRY_RUN && c.lat != null) {
      const { error: upErr } = await supabase
        .from('businesses')
        .update({
          address_lat: c.lat,
          address_lng: c.lng,
          address_place_id: c.placeId,
          address_precision: c.precision,
        })
        .eq('id', biz.id);
      if (upErr) console.error(`  update failed for ${biz.id}:`, upErr.message);
      else updated++;
    }
    await sleep(120); // stay under the geocoding QPS limit
  }
  console.log(`[businesses] updated=${updated} flagged=${flagged} dryRun=${DRY_RUN}`);
}

async function backfillOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('id, order_number, dropoff_address, dropoff_lat')
    .is('dropoff_lat', null)
    .is('dropoff_source', null)
    .not('dropoff_address', 'is', null)
    .limit(LIMIT);

  if (error) {
    console.error('[orders] fetch error:', error.message);
    return;
  }
  console.log(`[orders] ${data.length} without coordinates`);

  let updated = 0;
  let flagged = 0;
  for (const order of data) {
    const geo = await geocode(order.dropoff_address);
    const c = classify(geo);
    if (c.needsReview) flagged++;
    console.log(
      `  #${order.order_number}: ${c.lat != null ? `${c.lat},${c.lng} (${c.precision})` : 'UNRESOLVED'}${c.needsReview ? ' ⚠ review' : ''}`,
    );
    if (!DRY_RUN) {
      // Even a null geocode records source=text_only so the row is not
      // re-processed forever; coordinates are only written when resolved.
      const update = {
        dropoff_source: c.source,
        dropoff_precision: c.precision,
      };
      if (c.lat != null) {
        update.dropoff_lat = c.lat;
        update.dropoff_lng = c.lng;
        update.dropoff_place_id = c.placeId;
      }
      const { error: upErr } = await supabase.from('orders').update(update).eq('id', order.id);
      if (upErr) console.error(`  update failed for ${order.id}:`, upErr.message);
      else updated++;
    }
    await sleep(120);
  }
  console.log(`[orders] updated=${updated} flagged=${flagged} dryRun=${DRY_RUN}`);
}

(async () => {
  console.log(`Geolocation backfill starting (dryRun=${DRY_RUN}, limit=${LIMIT})`);
  await backfillBusinesses();
  await backfillOrders();
  console.log('Done.');
})();
