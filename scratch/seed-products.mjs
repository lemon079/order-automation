/**
 * Seed pharmacy + restaurant products into a business.
 *
 *   node scratch/seed-products.mjs                         # first business found
 *   node scratch/seed-products.mjs --org "My Org"          # first business of that org
 *   node scratch/seed-products.mjs --business <uuid>       # a specific business
 *   node scratch/seed-products.mjs --type pharmacy         # only pharmacy items
 *   node scratch/seed-products.mjs --type restaurant       # only restaurant items
 *   node scratch/seed-products.mjs --clear                 # delete existing products first
 *   node scratch/seed-products.mjs --dry                   # resolve + preview, no DB writes
 *
 * Uses the Supabase service-role key from .env.local. Products carry the same
 * business-type metadata the app uses (pharmacy: dosage/prescription_required,
 * restaurant: category/spice_level) plus `aliases` so the ordering agent's
 * search_catalog matches common customer phrasings.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

// ── args ──────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const getFlag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 ? (args[i + 1] ?? true) : undefined;
};
const orgName = getFlag('org');
const businessId = getFlag('business');
const type = (getFlag('type') || 'both').toString().toLowerCase(); // pharmacy | restaurant | both
const clear = args.includes('--clear');
const dry = args.includes('--dry');

// ── catalogs ────────────────────────────────────────────────────────────────
const PHARMACY = [
  { name: 'Panadol 500mg', price: 30, in_stock_quantity: 200, metadata: { dosage: '500mg', prescription_required: false, aliases: ['paracetamol', 'panadol', 'fever'] } },
  { name: 'Brufen 400mg', price: 45, in_stock_quantity: 150, metadata: { dosage: '400mg', prescription_required: false, aliases: ['ibuprofen', 'pain', 'brufen'] } },
  { name: 'Augmentin 625mg', price: 320, in_stock_quantity: 60, metadata: { dosage: '625mg', prescription_required: true, aliases: ['antibiotic', 'amoxicillin'] } },
  { name: 'Disprol Syrup 60ml', price: 120, in_stock_quantity: 80, metadata: { dosage: '120mg/5ml', prescription_required: false, aliases: ['syrup', 'kids fever'] } },
  { name: 'Ventolin Inhaler', price: 480, in_stock_quantity: 40, metadata: { dosage: '100mcg', prescription_required: true, aliases: ['inhaler', 'asthma', 'salbutamol'] } },
  { name: 'ORS Sachets (pack of 5)', price: 90, in_stock_quantity: 120, metadata: { dosage: '—', prescription_required: false, aliases: ['ors', 'rehydration', 'dehydration'] } },
  { name: 'Vitamin C 1000mg', price: 250, in_stock_quantity: 100, metadata: { dosage: '1000mg', prescription_required: false, aliases: ['vitamin c', 'immunity'] } },
  { name: 'Rigix 10mg (Cetirizine)', price: 60, in_stock_quantity: 90, metadata: { dosage: '10mg', prescription_required: false, aliases: ['allergy', 'cetirizine', 'antihistamine'] } },
];

const RESTAURANT = [
  { name: 'Chicken Biryani', price: 350, in_stock_quantity: 50, metadata: { category: 'Rice', spice_level: 'Medium', aliases: ['biryani', 'rice', 'chicken rice'] } },
  { name: 'Beef Nihari', price: 450, in_stock_quantity: 30, metadata: { category: 'Main Course', spice_level: 'Hot', aliases: ['nihari', 'beef'] } },
  { name: 'Chicken Karahi (Half)', price: 800, in_stock_quantity: 25, metadata: { category: 'Main Course', spice_level: 'Hot', aliases: ['karahi', 'chicken karahi'] } },
  { name: 'Zinger Burger', price: 420, in_stock_quantity: 60, metadata: { category: 'Fast Food', spice_level: 'Medium', aliases: ['burger', 'zinger', 'chicken burger'] } },
  { name: 'Loaded Fries', price: 280, in_stock_quantity: 70, metadata: { category: 'Sides', spice_level: 'Mild', aliases: ['fries', 'chips'] } },
  { name: 'Chicken Tikka (2pc)', price: 320, in_stock_quantity: 40, metadata: { category: 'BBQ', spice_level: 'Hot', aliases: ['tikka', 'bbq', 'grill'] } },
  { name: 'Garlic Naan', price: 80, in_stock_quantity: 100, metadata: { category: 'Bread', spice_level: 'Mild', aliases: ['naan', 'bread', 'roti'] } },
  { name: 'Soft Drink 500ml', price: 90, in_stock_quantity: 150, metadata: { category: 'Beverage', spice_level: 'Mild', aliases: ['coke', 'pepsi', 'drink', 'cola'] } },
];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    console.error('❌ NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_KEY missing from .env.local');
    process.exit(1);
  }
  const sb = createClient(url, key, { auth: { persistSession: false } });

  // ── resolve target business ──
  let bizId = businessId;
  let bizLabel = '';
  if (!bizId) {
    let query = sb
      .from('businesses')
      .select('id, name, business_type, organization_id, organizations(name)')
      .order('created_at', { ascending: true })
      .limit(1);
    if (orgName) {
      const { data: org, error: orgErr } = await sb
        .from('organizations').select('id').eq('name', orgName).maybeSingle();
      if (orgErr || !org) { console.error(`❌ Organization "${orgName}" not found.`); process.exit(1); }
      query = query.eq('organization_id', org.id);
    }
    const { data: biz, error } = await query.maybeSingle();
    if (error || !biz) { console.error('❌ No business found. Pass --org or --business.'); process.exit(1); }
    bizId = biz.id;
    bizLabel = `${biz.name} (${biz.business_type}) · org: ${biz.organizations?.name ?? '—'}`;
  } else {
    const { data: biz } = await sb.from('businesses').select('name, business_type').eq('id', bizId).maybeSingle();
    bizLabel = biz ? `${biz.name} (${biz.business_type})` : bizId;
  }
  console.log(`🎯 Target business: ${bizLabel}\n   id: ${bizId}`);

  // ── build rows ──
  const chosen = [];
  if (type === 'pharmacy' || type === 'both') chosen.push(...PHARMACY);
  if (type === 'restaurant' || type === 'both') chosen.push(...RESTAURANT);
  if (chosen.length === 0) { console.error(`❌ Unknown --type "${type}". Use pharmacy | restaurant | both.`); process.exit(1); }

  const rows = chosen.map((p) => ({
    business_id: bizId,
    name: p.name,
    price: p.price,
    in_stock_quantity: p.in_stock_quantity,
    metadata: p.metadata,
  }));

  if (dry) {
    console.log(`\n🔎 Dry run — would insert ${rows.length} products (${type})${clear ? ' after clearing existing' : ''}:`);
    for (const r of rows) console.log(`   • ${r.name} — Rs. ${r.price} (${r.in_stock_quantity} in stock)`);
    console.log('\n(no DB writes performed)');
    return;
  }

  if (clear) {
    const { error, count } = await sb
      .from('products').delete({ count: 'exact' }).eq('business_id', bizId);
    if (error) { console.error('❌ Failed to clear products:', error.message); process.exit(1); }
    console.log(`🧹 Cleared ${count ?? 0} existing products.`);
  }

  const { data, error } = await sb.from('products').insert(rows).select('id, name');
  if (error) { console.error('❌ Insert failed:', error.message); process.exit(1); }

  console.log(`\n✅ Inserted ${data.length} products (${type}):`);
  for (const r of data) console.log(`   • ${r.name}`);
}

main().catch((e) => { console.error('❌ Error:', e); process.exit(1); });
