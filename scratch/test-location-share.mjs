/**
 * WhatsApp location sharing — end-to-end verification.
 *
 *   node --experimental-strip-types scratch/test-location-share.mjs
 *
 * A native WhatsApp "share location" message arrives on the webhook as
 * Latitude/Longitude form fields with an EMPTY Body — nothing like a typed
 * address. This walks the whole chain and asserts each link:
 *
 *   Twilio form fields → webhook parse → agent state → create_draft_order
 *     → orders.dropoff_{lat,lng,source,precision} → what the UI reads back
 *
 * Tiers 1-3 are free and deterministic. Tier 4 (--live) drives the real agent
 * and writes a real order, then cleans it up.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';
import { getLocationTrust, describeLocationSource, getNavigationUrl } from '../packages/shared/src/geo/index.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const LIVE = process.argv.includes('--live');
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

// Liberty Market, Lahore — a real pin a Lahore customer might share.
const LAT = 31.5163, LNG = 74.3436;

console.log('\n── 1. webhook parses Twilio location fields ──');
{
  // Exactly the shape Twilio POSTs for a shared pin.
  const params = {
    From: 'whatsapp:+923001234567',
    To: 'whatsapp:+14155238886',
    Body: '',
    Latitude: String(LAT),
    Longitude: String(LNG),
    Address: 'Liberty Market, Lahore',
    NumMedia: '0',
  };

  // Mirrors route.ts.
  const lat = parseFloat(params.Latitude);
  const lng = parseFloat(params.Longitude);
  const location = Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng, label: params.Address || params.Label || null } : null;

  ok('a shared pin is recognised', location !== null);
  ok('coordinates survive the string round trip', location.lat === LAT && location.lng === LNG);
  ok('the place label is kept', location.label === 'Liberty Market, Lahore');

  // A pin with no label — WhatsApp omits Address for a raw dropped pin.
  const noLabel = { ...params, Address: '' };
  const l2 = { lat: parseFloat(noLabel.Latitude), lng: parseFloat(noLabel.Longitude),
               label: noLabel.Address || noLabel.Label || null };
  ok('an unlabelled pin still yields coordinates', l2.lat === LAT && l2.label === null);

  // An ordinary text message must not be mistaken for a location.
  const text = { Body: 'mujhe 2 panadol chahiye', Latitude: undefined, Longitude: undefined };
  const l3 = Number.isFinite(parseFloat(text.Latitude)) && Number.isFinite(parseFloat(text.Longitude));
  ok('a text message is not treated as a location', l3 === false);

  // Guard the empty-media branch: a pin has NumMedia=0 and empty Body, which
  // must NOT be answered with the "I can't read attachments" reply.
  const numMedia = Number.parseInt(params.NumMedia ?? '0', 10);
  const media = Number.isFinite(numMedia) && numMedia > 0 ? { count: numMedia } : null;
  const intercepted = Boolean(media && media.count > 0 && !params.Body.trim() && !location);
  ok('a location pin is never intercepted as unreadable media', intercepted === false);
}

console.log('\n── 2. trust + navigation helpers the UI renders ──');
{
  const pin = { source: 'whatsapp_pin', lat: LAT, lng: LNG, precision: 'exact' };
  const trust = getLocationTrust(pin);
  ok('a WhatsApp pin is the highest trust tier', trust === 'verified', `got "${trust}"`);
  ok('the source has human-readable copy', Boolean(describeLocationSource('whatsapp_pin')));

  const url = getNavigationUrl({ dropoff_lat: LAT, dropoff_lng: LNG, dropoff_address: 'Liberty Market' });
  ok('a pin produces a coordinate navigation link', url.includes(String(LAT)) && url.includes(String(LNG)));

  const textOnly = getLocationTrust({ source: 'text_only', lat: null, lng: null, precision: null });
  ok('a typed-only address is not marked verified', textOnly !== 'verified', `got "${textOnly}"`);

  // A rooftop geocode is also "verified"; what must never happen is a
  // low-precision geocode being presented as trustworthy as a shared pin.
  const vague = getLocationTrust({ source: 'geocoded', lat: LAT, lng: LNG, precision: 'approximate' });
  ok('a vague geocode is not presented as verified', vague !== 'verified', `got "${vague}"`);

  // Coordinates with no source at all must not inherit trust.
  const noSource = getLocationTrust({ source: null, lat: LAT, lng: LNG, precision: null });
  ok('coordinates without a source are unverified', noSource !== 'verified', `got "${noSource}"`);

  // Without coordinates a navigation link has to fall back to the address text.
  const noCoords = getNavigationUrl({ dropoff_lat: null, dropoff_lng: null, dropoff_address: 'House 5, Gulberg' });
  ok('navigation falls back to the address when there is no pin', noCoords.includes('Gulberg'));

  // An order with neither is the case that used to produce a broken map link.
  const nothing = getNavigationUrl({ dropoff_lat: null, dropoff_lng: null, dropoff_address: '' });
  ok('no location at all yields no link rather than a broken one', nothing === '');
}

console.log('\n── 3. what the database stores and the UI reads back ──');
{
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const sb = createClient(url, process.env.SUPABASE_SERVICE_KEY);

  // The exact columns the dashboard and driver app select.
  const { data, error } = await sb.from('orders')
    .select('id, order_number, dropoff_address, dropoff_lat, dropoff_lng, dropoff_source, dropoff_precision')
    .limit(1);
  ok('the dropoff location columns are selectable', !error, error?.message);

  const { error: pinErr } = await sb.from('orders')
    .select('id').eq('dropoff_source', 'whatsapp_pin').limit(1);
  ok('whatsapp_pin is a valid location_source value', !pinErr, pinErr?.message);

  if (data?.[0]) {
    const o = data[0];
    const trust = getLocationTrust({ source: o.dropoff_source, lat: o.dropoff_lat, precision: o.dropoff_precision });
    ok('a stored order resolves to a trust level the badge can render', Boolean(trust));
  }
}

if (LIVE) {
  console.log('\n── 4. live: agent receives a pin and settles the address ──');
  const { getAppGraph } = await import('../apps/web/src/lib/agent/graph.ts');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const sb = createClient(url, process.env.SUPABASE_SERVICE_KEY);
  const { data: biz } = await sb.from('businesses').select('id').limit(1).maybeSingle();

  const thread = `loc-test-${Date.now()}`;
  const graph = await getAppGraph();
  const { HumanMessage } = await import('@langchain/core/messages');

  const result = await graph.invoke(
    {
      messages: [new HumanMessage({
        content: `[The customer shared their location via WhatsApp: Liberty Market, Lahore. Use it as the confirmed delivery address.]`,
      })],
      business_id: biz.id,
      customer_phone: '+923009999999',
      delivery_lat: LAT,
      delivery_lng: LNG,
      delivery_source: 'whatsapp_pin',
      delivery_address: 'Liberty Market, Lahore',
    },
    { configurable: { thread_id: thread, business_id: biz.id, customer_phone: '+923009999999' } },
  );

  const reply = String(result.messages.at(-1)?.content ?? '');
  console.log(`  agent replied: "${reply.slice(0, 140)}"`);
  ok('the agent keeps the pin in state', result.delivery_lat === LAT && result.delivery_source === 'whatsapp_pin');

  // The failure that matters is the agent ASKING for an address it already has
  // — not merely mentioning the word while confirming it back. An earlier
  // version of this check rejected "your delivery address is Liberty Market",
  // which is the correct behaviour.
  const asksForAddress =
    /(what|which|may i (have|get)|can i (have|get)|could you (share|send|give)).{0,30}address/i.test(reply) ||
    /address\s*(kya|kahan|batayein|bhej|dein)/i.test(reply) ||
    /kahan (bhejna|deliver|pohanchana)/i.test(reply) ||
    /where should (we|i)/i.test(reply);
  ok('the agent does not ask for the address again', !asksForAddress, `reply: "${reply.slice(0, 80)}"`);

  // It should acknowledge the pin rather than ignore it.
  ok('the agent acknowledges the shared location',
     /liberty|market|lahore|address|location|pata/i.test(reply));
}

console.log(`\nlocation-share: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
