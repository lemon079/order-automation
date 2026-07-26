/**
 * The greeting turn: a bare "hi" must be answered with a greeting and an
 * invitation to order — NOT with a demand for the customer's name and number.
 *
 *   node --experimental-strip-types --import ./scratch/ts-resolve.mjs scratch/test-greeting.mjs
 *
 * Each probe uses a fresh thread id, so nothing is inherited from a previous
 * conversation's checkpoint.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path'; import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const { getAppGraph } = await import('../apps/web/src/lib/agent/graph.ts');
const { HumanMessage } = await import('@langchain/core/messages');

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
                        process.env.SUPABASE_SERVICE_KEY);
const { data: biz } = await sb.from('businesses').select('id, name').limit(1).maybeSingle();
console.log(`business: ${biz.name}\nprovider: ${process.env.AGENT_MODEL_PROVIDER || 'gemini'}\n`);

const GREETINGS = ['hi', 'hello', 'salam', 'assalam o alaikum', 'hey'];
const graph = await getAppGraph();
let bad = 0;

// The Gemini free tier allows ~5 requests/minute, and a probe that calls a tool
// costs two. Without a pause the run dies on a 429 partway through and reports a
// failure that is really a quota limit.
const THROTTLE_MS = Number(process.env.EVAL_THROTTLE_MS ?? (process.env.AGENT_MODEL_PROVIDER === 'gemini' ? 25_000 : 0));
const pause = () => THROTTLE_MS ? new Promise(r => setTimeout(r, THROTTLE_MS)) : Promise.resolve();
if (THROTTLE_MS) console.log(`throttling ${THROTTLE_MS / 1000}s between probes
`);

for (const [i, g] of GREETINGS.entries()) {
  const thread = `greet-${Date.now()}-${i}`;
  const r = await graph.invoke(
    { messages: [new HumanMessage({ content: g })], business_id: biz.id, customer_phone: '+923008888888' },
    { configurable: { thread_id: thread, business_id: biz.id, customer_phone: '+923008888888' } },
  );
  const reply = String(r.messages.at(-1)?.content ?? '').replace(/\s+/g, ' ').trim();

  // The failure: asking for personal details before knowing what they want.
  const asksDetails = /(name|naam).{0,40}(number|contact|phone|nambar)|(number|contact).{0,40}(name|naam)/i.test(reply);
  const invitesOrder = /(what|kya).{0,40}(order|like|get|want|chahiye|chahie)|how can i help|kya chahiye|place an order|today\?/i.test(reply);

  const verdict = asksDetails ? '❌ asks for name/number' : invitesOrder ? '✅ invites an order' : '⚠️  neither';
  if (asksDetails || !invitesOrder) bad++;
  console.log(`"${g}"\n  ${verdict}\n  → ${reply.slice(0, 160)}\n`);
}

// Regression: the greeting rule must not swallow a real order. A first message
// that already names a product should go straight to the catalog, not be met
// with "what would you like?".
console.log('── regression: an order as the FIRST message ──');
for (const [i, m] of ['2 panadol chahiye', 'do panadol bhej dein'].entries()) {
  const thread = `order-first-${Date.now()}-${i}`;
  const r = await graph.invoke(
    { messages: [new HumanMessage({ content: m })], business_id: biz.id, customer_phone: '+923008888888' },
    { configurable: { thread_id: thread, business_id: biz.id, customer_phone: '+923008888888' } },
  );
  const reply = String(r.messages.at(-1)?.content ?? '').replace(/\s+/g, ' ').trim();
  // It should engage with the product, not ask an opening question.
  const stalled = /(what|kya).{0,30}(would you like|can i get|chahiye)\s*[?？]?$/i.test(reply);
  const engaged = /panadol|stock|available|nahi|price|rs\.?\s*\d|quantity|kitn/i.test(reply);
  if (stalled || !engaged) bad++;
  console.log(`"${m}"
  ${stalled ? '❌ stalled with an opening question' : engaged ? '✅ engaged with the product' : '⚠️  unclear'}
  → ${reply.slice(0, 160)}
`);
  await pause();
}

console.log(`${GREETINGS.length + 2 - bad}/${GREETINGS.length + 2} cases correct`);
process.exitCode = bad ? 1 : 0;
