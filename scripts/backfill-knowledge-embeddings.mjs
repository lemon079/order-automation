/**
 * Backfill 768-dim unit-normalized Gemini embeddings for business_knowledge rows
 * that currently have `embedding IS NULL`.
 *
 *   node scripts/backfill-knowledge-embeddings.mjs
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const EMBEDDING_DIMS = 768;
const TIMEOUT_MS = 8_000;
const KEY = process.env.GOOGLE_API_KEY?.trim();
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

if (!KEY || !SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing GOOGLE_API_KEY, SUPABASE_URL, or SUPABASE_SERVICE_KEY in .env.local');
  process.exit(1);
}

function normalizeL2(values) {
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMS) return null;
  let sumSq = 0;
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return null;
  return values.map((v) => v / norm);
}

async function embed(content, title) {
  const payload = {
    content: { parts: [{ text: content.trim().slice(0, 8_000) }] },
    taskType: 'RETRIEVAL_DOCUMENT',
    outputDimensionality: EMBEDDING_DIMS,
  };
  if (title && title.trim()) {
    payload.title = title.trim().slice(0, 200);
  }

  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': KEY,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) return null;
  const body = await res.json();
  return normalizeL2(body.embedding?.values);
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const { data: rows, error } = await sb
  .from('business_knowledge')
  .select('id, title, content')
  .is('embedding', null);

if (error) {
  console.error('Query failed:', error.message);
  process.exit(1);
}
if (!rows || rows.length === 0) {
  console.log('Nothing to backfill.');
  process.exit(0);
}

console.log(`Backfilling ${rows.length} row(s)...`);
let done = 0;
let failed = 0;

for (const r of rows) {
  const vec = await embed(r.content, r.title);
  if (!vec) {
    failed++;
    console.error(`  failed ${r.id}: embedding request failed`);
    continue;
  }
  const { error: upErr } = await sb
    .from('business_knowledge')
    .update({ embedding: `[${vec.join(',')}]` })
    .eq('id', r.id);
  if (upErr) {
    failed++;
    console.error(`  failed ${r.id}: ${upErr.message}`);
  } else {
    done++;
  }
}

console.log(`Embedded ${done}, failed ${failed}.`);
process.exit(failed === 0 ? 0 : 1);
