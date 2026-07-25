/**
 * Phase 2b proof: semantic (vector) retrieval of business knowledge.
 *
 *   node scratch/test-knowledge-vectors.mjs
 *
 * Seeds two Q&As on the E2E test business WITH embeddings, then queries them
 * using DIFFERENT words (no keyword overlap) and asserts the vector RPC still
 * ranks the right one first. Cleans up afterwards.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const KEY = process.env.GOOGLE_API_KEY;
async function embed(text, taskType) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: { parts: [{ text }] }, taskType, outputDimensionality: 768 }),
    },
  );
  const b = await res.json();
  return b.embedding?.values ?? null;
}
const vec = (a) => `[${a.join(',')}]`;

let pass = 0, fail = 0;
const ok = (label, cond) => cond ? (pass++, console.log(`✓ ${label}`)) : (fail++, console.error(`✗ ${label}`));

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { persistSession: false } },
);

// Target: --business <uuid>, else the E2E fixture org if it exists, else the
// first business in the database. The hard-coded E2E org used to be required,
// which made this script unrunnable on a normal dev database.
const argBiz = (() => { const i = process.argv.indexOf('--business'); return i !== -1 ? process.argv[i + 1] : null; })();
let bid = argBiz;
if (!bid) {
  const { data: org } = await sb.from('organizations').select('id').eq('name', 'E2E Test Organization').maybeSingle();
  const query = sb.from('businesses').select('id, name').order('created_at').limit(1);
  const { data: biz } = await (org ? query.eq('organization_id', org.id) : query).maybeSingle();
  if (!biz) { console.error('No business found. Pass --business <uuid>.'); process.exit(1); }
  bid = biz.id;
  console.log(`(no --business given; using "${biz.name}")`);
}

// Fixture titles are namespaced and deletes are scoped to them: a blanket
// delete on business_id wipes the owner's real knowledge base when this runs
// against a live dev database (it did, once).
const FIXTURE_TITLES = ['ZZ-TEST Off days', 'ZZ-TEST Delivery charges'];
await sb.from('business_knowledge').delete().eq('business_id', bid).in('title', FIXTURE_TITLES);
try {
  const docs = [
    { title: 'ZZ-TEST Off days', content: 'We are closed on Sundays and public holidays.' },
    { title: 'ZZ-TEST Delivery charges', content: 'Delivery costs Rs 100 within the city.' },
  ];
  for (const d of docs) {
    const e = await embed(`${d.title} — ${d.content}`, 'RETRIEVAL_DOCUMENT');
    await sb.from('business_knowledge').insert({ business_id: bid, title: d.title, content: d.content, embedding: vec(e) });
  }

  // Queries share NO keywords with the stored answers.
  const q1 = await embed('do you open on weekends?', 'RETRIEVAL_QUERY');
  const { data: r1 } = await sb.rpc('match_business_knowledge', { p_business_id: bid, p_query_embedding: vec(q1), p_match_count: 2 });
  console.log(`  "do you open on weekends?" → ${r1?.[0]?.title} (sim ${r1?.[0]?.similarity?.toFixed(3)})`);
  ok('semantic: weekends question → "Off days"', r1?.[0]?.title === 'ZZ-TEST Off days');

  const q2 = await embed('how much do you charge for shipping?', 'RETRIEVAL_QUERY');
  const { data: r2 } = await sb.rpc('match_business_knowledge', { p_business_id: bid, p_query_embedding: vec(q2), p_match_count: 2 });
  console.log(`  "how much for shipping?" → ${r2?.[0]?.title} (sim ${r2?.[0]?.similarity?.toFixed(3)})`);
  ok('semantic: shipping question → "Delivery charges"', r2?.[0]?.title === 'ZZ-TEST Delivery charges');
} finally {
  await sb.from('business_knowledge').delete().eq('business_id', bid).in('title', FIXTURE_TITLES);
  console.log('🧹 cleaned up (fixture rows only)');
}

console.log(`\nknowledge-vectors: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
