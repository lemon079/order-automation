/**
 * An order the offer cascade could not place must still be assignable by the
 * owner. Walks the real path: park an order in needs_attention, assign a
 * driver, confirm it lands in `assigned` with the audit row written.
 *
 *   node scratch/test-manual-rescue.mjs
 *
 * Creates its own order and removes it afterwards.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path'; import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
                        process.env.SUPABASE_SERVICE_KEY);
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { c ? (pass++, console.log(`  ✓ ${n}`)) : (fail++, console.log(`  ✗ ${n}${d ? ` — ${d}` : ''}`)); };

const { data: biz } = await sb.from('businesses').select('id, name').limit(1).maybeSingle();
const { data: drv } = await sb.from('drivers').select('id, name').eq('business_id', biz.id).limit(1).maybeSingle();
if (!drv) { console.log('no driver in this business — cannot test'); process.exit(1); }
console.log(`business: ${biz.name}\ndriver:   ${drv.name}\n`);

// 1. An order the cascade gave up on.
const { data: order, error: insErr } = await sb.from('orders').insert({
  business_id: biz.id,
  customer_name: 'ZZ-TEST rescue',
  customer_phone: '+923000000000',
  dropoff_address: 'ZZ-TEST address',
  items: [{ name: 'ZZ-TEST item', quantity: 1, price: 0 }],
  status: 'needs_attention',
  escalation_reason: 'all_declined',
  payment_method: 'cod',
  delivery_fee: 0,
  total_amount: 0,
}).select().single();
ok('an order can be parked in needs_attention', !insErr, insErr?.message);
if (insErr) process.exit(1);

// 2. The owner assigns a driver — exactly what the dashboard button does.
const { data: updated, error: updErr } = await sb.from('orders')
  .update({ status: 'assigned', assigned_driver_id: drv.id })
  .eq('id', order.id).eq('business_id', biz.id).select().single();
ok('the owner can assign a driver to it', !updErr, updErr?.message);
ok('the order moves to assigned', updated?.status === 'assigned', `got "${updated?.status}"`);
ok('the driver is recorded', updated?.assigned_driver_id === drv.id);

// 3. escalation_reason is deliberately kept: the order DID need a human, and
//    the analytics straight-through rate must keep counting it as such.
ok('the escalation reason is preserved for reporting', updated?.escalation_reason === 'all_declined',
   `got "${updated?.escalation_reason}"`);

// 4. Audit row, as the PATCH route writes it.
const { error: asgErr } = await sb.from('assignments').insert({ order_id: order.id, driver_id: drv.id });
ok('an assignment audit row can be written', !asgErr, asgErr?.message);

// 5. The driver must now see it in their active list.
const { data: active } = await sb.from('orders').select('id')
  .eq('assigned_driver_id', drv.id).in('status', ['assigned', 'in_transit']);
ok('it appears in the driver\'s active deliveries', (active ?? []).some(o => o.id === order.id));

await sb.from('assignments').delete().eq('order_id', order.id);
await sb.from('orders').delete().eq('id', order.id);
console.log(`\nmanual-rescue: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
