/**
 * Backfill embeddings for business_knowledge rows created before Phase 2b (or
 * saved while embeddings were unavailable). Rows without an embedding fall back
 * to keyword search, so this is optional — it just upgrades them to semantic.
 *
 *   node scratch/backfill-knowledge-embeddings.mjs
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const KEY = process.env.GOOGLE_API_KEY;
async function embed(text) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: { parts: [{ text }] }, taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 768 }),
    },
  );
  if (!res.ok) return null;
  const b = await res.json();
  return b.embedding?.values ?? null;
}

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { persistSession: false } },
);

const { data: rows, error } = await sb
  .from('business_knowledge')
  .select('id, title, content')
  .is('embedding', null);

if (error) { console.error('❌', error.message); process.exit(1); }
if (!rows || rows.length === 0) { console.log('✅ Nothing to backfill.'); process.exit(0); }

console.log(`Backfilling ${rows.length} row(s)…`);
let done = 0, failed = 0;
for (const r of rows) {
  const e = await embed([r.title, r.content].filter(Boolean).join(' — '));
  if (!e) { failed++; console.error(`  ✗ ${r.id} — embed failed`); continue; }
  const { error: upErr } = await sb.from('business_knowledge').update({ embedding: `[${e.join(',')}]` }).eq('id', r.id);
  if (upErr) { failed++; console.error(`  ✗ ${r.id} — ${upErr.message}`); }
  else { done++; }
}
console.log(`\n✅ Embedded ${done}, failed ${failed}.`);
process.exit(failed === 0 ? 0 : 1);
