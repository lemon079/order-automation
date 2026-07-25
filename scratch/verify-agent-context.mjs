/**
 * Verify the WhatsApp agent actually receives business details.
 *
 *   node --experimental-strip-types scratch/verify-agent-context.mjs
 *
 * Two checks:
 *  1. DB → context: the exact columns fetch_business_context selects are present
 *     on a business, and derive the flags the agent sees (jazzcash_available,
 *     support_phones, support_whatsapp_enabled).
 *  2. context → prompt: buildSystemPrompt injects those details into the system
 *     prompt (payment choice, support numbers, recap rule; and the empty-config
 *     fallbacks). Uses the REAL prompt builder from the app.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';
import { buildSystemPrompt } from '../apps/web/src/lib/agent/prompts.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

let pass = 0, fail = 0;
const ok = (label, cond) => cond ? (pass++, console.log(`✓ ${label}`)) : (fail++, console.error(`✗ ${label}`));

// ── 1. DB → context (uses a throwaway edit on the first business, then restores) ──
const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { persistSession: false } },
);
const { data: biz } = await sb
  .from('businesses')
  .select('id, jazzcash_number, support_phones, support_whatsapp_enabled')
  .order('created_at', { ascending: true })
  .limit(1)
  .single();

const original = {
  jazzcash_number: biz.jazzcash_number,
  support_phones: biz.support_phones,
  support_whatsapp_enabled: biz.support_whatsapp_enabled,
};

try {
  await sb.from('businesses').update({
    jazzcash_number: '+923009998877',
    support_phones: ['+923001112222', '+923004445555'],
    support_whatsapp_enabled: true,
  }).eq('id', biz.id);

  // The exact select fetch_business_context runs.
  const { data } = await sb
    .from('businesses')
    .select('name, business_type, phone, address, jazzcash_number, support_phones, support_whatsapp_enabled')
    .eq('id', biz.id)
    .single();

  ok('DB exposes jazzcash_number', Boolean(data.jazzcash_number));
  ok('DB exposes 2 support_phones', (data.support_phones ?? []).length === 2);
  ok('DB exposes support_whatsapp_enabled', data.support_whatsapp_enabled === true);
} finally {
  await sb.from('businesses').update(original).eq('id', biz.id);
}

// ── 2. context → prompt (the real builder) ──
const fullCtx = {
  name: 'Test Mart', type: 'restaurant', tone: 'casual',
  jazzcash_available: true,
  support_phones: ['+923001112222', '+923004445555'],
  support_whatsapp_enabled: true,
};
const p = buildSystemPrompt(fullCtx, 'gathering_items', 'biz-123');
ok('prompt offers JazzCash + COD choice', /JazzCash/.test(p) && /COD|Cash on Delivery/.test(p) && /MUST ask/.test(p));
ok('prompt declines unsupported methods', /EasyPaisa|card|bank transfer/i.test(p));
ok('prompt includes support number #1', p.includes('+923001112222'));
ok('prompt includes support number #2', p.includes('+923004445555'));
ok('prompt says call or WhatsApp (toggle on)', /call or WhatsApp/.test(p));
ok('prompt shares support numbers after order', /After an order is created/.test(p));
ok('prompt has recap-on-demand rule', /Recap request/.test(p) && /what do you have so far/i.test(p));
ok('prompt routes business questions to knowledge tool', /search_business_knowledge/.test(p) && /never invent a policy/i.test(p));

// Empty-config fallbacks.
const bare = { name: 'Bare Shop', type: 'general', tone: 'friendly', jazzcash_available: false, support_phones: [], support_whatsapp_enabled: false };
const pb = buildSystemPrompt(bare, 'greeting', 'biz-0');
ok('empty config → COD only', /accepts \*\*Cash on Delivery \(COD\)\*\* only/.test(pb));
ok('empty config → "we\'ll get back to you in a minute!"', /We'll get back to you in a minute!/.test(pb));
ok('empty config → never invent a support number', /never invent one/i.test(pb));

console.log(`\nagent-context: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
