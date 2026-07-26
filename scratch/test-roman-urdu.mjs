/**
 * Roman Urdu support — evaluation harness for the WhatsApp ordering agent.
 *
 *   node --experimental-strip-types scratch/test-roman-urdu.mjs          # prompt checks only (free, no DB/LLM)
 *   node --experimental-strip-types scratch/test-roman-urdu.mjs --live   # + live single-turn agent probes
 *
 * Two tiers:
 *
 *  1. PROMPT CHECKS (default) — assert buildSystemPrompt actually injects the
 *     Roman Urdu guidance: language mirroring, English-only tool queries, the
 *     affirmation list, and the "acha is not a yes" carve-out. Deterministic,
 *     uses the REAL prompt builder, costs nothing.
 *
 *  2. LIVE PROBES (--live) — send one Roman Urdu message per case to the real
 *     LangGraph agent and score the reply. Deliberately SINGLE-TURN: a lone
 *     message can never reach the confirmation step, so no orders are created.
 *
 *     Side effect warning: the escalation case legitimately writes a
 *     `support_requests` row (that is what a correct result looks like). Skip it
 *     with --no-escalate if you don't want the row.
 *
 * Requires (live only): .env.local with GOOGLE_API_KEY, DATABASE_URL,
 * NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, and a business that has
 * products seeded (see scratch/seed-products.mjs).
 */
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';
import { buildSystemPrompt } from '../apps/web/src/lib/agent/prompts.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const LIVE = process.argv.includes('--live');
const NO_ESCALATE = process.argv.includes('--no-escalate');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
  if (cond) { pass++; console.log(`✓ ${label}`); }
  else { fail++; console.error(`✗ ${label}${detail ? `\n    ${detail}` : ''}`); }
};

// ── Tier 1: prompt checks ──────────────────────────────────────────────────────
console.log('\n── Prompt checks (Roman Urdu guidance) ──\n');

const profile = {
  name: 'Test Kitchen',
  type: 'restaurant',
  tone: 'casual',
  jazzcash_available: true,
  jazzcash_number: '+923001234567',
  support_phones: ['+923001112222'],
  support_whatsapp_enabled: true,
  address: 'Gulberg, Lahore',
  phone: '+923004445555',
};
const prompt = buildSystemPrompt(profile, 'greeting', '11111111-1111-1111-1111-111111111111');
const has = (s) => prompt.toLowerCase().includes(s.toLowerCase());

ok('prompt has a Language section', has('## Language'));
ok('instructs mirroring the customer language', has('Mirror the customer'));
ok('accepts Roman Urdu spelling variance', has('chahiye/chahie/chaiye'));
ok('forbids translating product names', has('Never translate a product name'));
ok('maps Roman Urdu number words', has('do=2') && has('teen=3') && has('darjan'));
ok('disambiguates "do" as the number 2', has('means the number 2'));
ok('requires English catalog search', has('Search in English'));
ok('gives translation examples for search', has('murgh') && has('chicken'));
ok('requires exact catalog name in create_draft_order', has('EXACTLY as `search_catalog` returned it'));
ok('lists Roman Urdu affirmations', has('theek hai') && has('kar do') && has('ji haan'));
ok('treats bare "acha" as acknowledgement, not confirmation', has('ACKNOWLEDGEMENT, not a confirmation'));
ok('requires English knowledge-base queries', has('Pass the query in English'));
ok('business-profile numbers beat knowledge results', has('Phone numbers are NOT taken from knowledge'));
ok('lists Roman Urdu escalation cues', has('samajh nahi aa raha') && has('baat karwao'));
ok('keeps tool calls in English', has('Every tool call stays in English'));

// ── Tier 2: live single-turn probes ────────────────────────────────────────────

/**
 * Heuristic Roman Urdu detector: whole-word match against function words that
 * do not occur in English. Documented as a heuristic — it is a sanity signal for
 * "did the agent switch language", not a linguistic classifier.
 */
const RU_MARKERS = new Set([
  'aap', 'aapka', 'aapki', 'aapko', 'hai', 'hain', 'kya', 'karo', 'kar', 'karein', 'kijiye',
  'ji', 'jee', 'haan', 'han', 'theek', 'thik', 'chahiye', 'chahie', 'chahiyega', 'chahiyein',
  'mein', 'nahi', 'nahin', 'kitne', 'kitna', 'kitni', 'bhej', 'dein', 'den', 'dijiye',
  'shukriya', 'aur', 'apna', 'batayen', 'batao', 'bataye', 'kripya', 'acha', 'achha', 'bilkul',
  'ka', 'ki', 'ke', 'ko', 'se', 'hum', 'mera', 'meri', 'mujhe', 'liye', 'raha', 'rahi', 'rahe',
  'hoga', 'hogi', 'sakta', 'sakte', 'sakti', 'milega', 'milegi', 'zaroor', 'abhi', 'phir',
]);
const looksRomanUrdu = (text) => {
  const words = String(text).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const hits = words.filter((w) => RU_MARKERS.has(w));
  return { isRU: hits.length >= 2, hits: [...new Set(hits)].slice(0, 6) };
};

const CASES = [
  {
    id: 'simple-order',
    msg: 'mujhe 2 burger chahiye',
    expectTools: ['search_catalog'],
    why: 'plain Roman Urdu item request should trigger a catalog search',
  },
  {
    id: 'translation',
    msg: 'murgh biryani chahiye',
    expectTools: ['search_catalog'],
    expectEnglishQuery: ['chicken'],
    why: '"murgh" should be searched as the English term "chicken"',
  },
  {
    id: 'spelling-variant',
    msg: 'mujay chikan chahie',
    expectTools: ['search_catalog'],
    why: 'non-standard spelling should still be understood',
  },
  {
    id: 'number-words',
    msg: 'teen coke bhej do',
    expectTools: ['search_catalog'],
    why: '"teen" = 3 should parse as a quantity',
  },
  {
    id: 'code-switch',
    msg: 'I want 2 burgers aur ek coke bhi',
    expectTools: ['search_catalog'],
    why: 'mixed English/Roman Urdu in one message',
  },
  {
    id: 'business-question',
    msg: 'delivery kitni der mein hoti hai?',
    expectTools: ['search_business_knowledge'],
    expectEnglishQuery: ['delivery'],
    why: 'policy question should hit the knowledge base with an English query',
  },
  {
    id: 'escalation',
    msg: 'samajh nahi aa raha, kisi bande se baat karwao',
    expectTools: ['escalate_to_support'],
    why: 'explicit request for a human should escalate',
    sideEffect: true,
  },
  {
    id: 'greeting',
    msg: 'assalam o alaikum, kya milta hai aap ke pass?',
    expectTools: [],
    why: 'greeting needs no tool call, just a Roman Urdu reply',
  },
];

if (!LIVE) {
  console.log('\n(skipping live agent probes — pass --live to run them)');
} else {
  console.log('\n── Live agent probes (single-turn, no orders created) ──\n');

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY,
    { auth: { persistSession: false } },
  );

  const { data: biz } = await sb
    .from('businesses')
    .select('id, name')
    .order('created_at', { ascending: true })
    .limit(1)
    .single();

  if (!biz) {
    console.error('✗ no business found — seed one first');
    process.exit(1);
  }

  const { count: productCount } = await sb
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('business_id', biz.id);

  console.log(`business: ${biz.name} (${biz.id}) — ${productCount ?? 0} products\n`);
  if (!productCount) {
    console.warn('⚠ this business has no products; catalog cases will legitimately find nothing.\n');
  }

  const { getAppGraph } = await import('../apps/web/src/lib/agent/graph.ts');
  const { HumanMessage } = await import('@langchain/core/messages');
  const { provider } = await import('../apps/web/src/lib/agent/llm.ts');
  const graph = await getAppGraph();

  // Which model produced these numbers matters — AGENT_MODEL_PROVIDER=ollama
  // measures the local open-weight model, not the Gemini path used in production.
  console.log(`model provider: ${provider}${provider === 'ollama' ? `  (${process.env.OLLAMA_MODEL ?? 'default'})` : ''}\n`);

  const cases = NO_ESCALATE ? CASES.filter((c) => !c.sideEffect) : CASES;
  const scores = { language: 0, tools: 0, englishQuery: 0, langTotal: 0, toolTotal: 0, queryTotal: 0 };

  // Gemini's free tier allows only a few requests per minute and each case costs
  // 2+ calls (agent → tool → agent), so pace them or the run dies on 429.
  const throttleMs = Number(process.env.EVAL_THROTTLE_MS ?? (provider === 'gemini' ? 30000 : 0));
  let firstCase = true;

  for (const c of cases) {
    if (!firstCase && throttleMs > 0) await new Promise((r) => setTimeout(r, throttleMs));
    firstCase = false;
    const phone = 'whatsapp:+920000000001';
    // Unique thread per case+run so cases never share conversation history.
    const threadId = `rueval:${biz.id}:${c.id}:${Date.now()}`;
    try {
      const res = await graph.invoke(
        { messages: [new HumanMessage(c.msg)], business_id: biz.id, customer_phone: phone },
        { configurable: { thread_id: threadId, business_id: biz.id, customer_phone: phone } },
      );

      const msgs = res.messages ?? [];
      const calledTools = msgs.flatMap((m) =>
        Array.isArray(m.tool_calls) ? m.tool_calls.map((t) => ({ name: t.name, args: t.args })) : [],
      );
      const toolNames = [...new Set(calledTools.map((t) => t.name))];
      const reply = String(msgs[msgs.length - 1]?.content ?? '');

      console.log(`\n[${c.id}] "${c.msg}"`);
      console.log(`  reply: ${reply.replace(/\s+/g, ' ').slice(0, 140)}${reply.length > 140 ? '…' : ''}`);
      console.log(`  tools: ${toolNames.length ? toolNames.join(', ') : '(none)'}`);

      // 1. language mirroring
      const { isRU, hits } = looksRomanUrdu(reply);
      scores.langTotal++;
      if (isRU) scores.language++;
      ok(`  ${c.id}: replied in Roman Urdu`, isRU, isRU ? '' : `markers found: [${hits.join(', ')}]`);

      // 2. expected tool usage
      scores.toolTotal++;
      const toolsOk = c.expectTools.length === 0
        ? true
        : c.expectTools.every((t) => toolNames.includes(t));
      if (toolsOk) scores.tools++;
      ok(`  ${c.id}: expected tools (${c.expectTools.join(', ') || 'none required'})`, toolsOk,
        toolsOk ? '' : `got: [${toolNames.join(', ')}] — ${c.why}`);

      // 3. tool query translated to English
      if (c.expectEnglishQuery) {
        scores.queryTotal++;
        const queries = calledTools.map((t) => String(t.args?.query ?? '').toLowerCase());
        const queryOk = c.expectEnglishQuery.some((term) =>
          queries.some((q) => q.includes(term.toLowerCase())),
        );
        if (queryOk) scores.englishQuery++;
        ok(`  ${c.id}: tool queried in English`, queryOk,
          queryOk ? '' : `queries: [${queries.join(' | ')}] — expected one containing "${c.expectEnglishQuery.join('" or "')}"`);
      }
    } catch (e) {
      fail++;
      console.error(`✗ [${c.id}] threw: ${e?.message ?? e}`);
    }
  }

  const pct = (n, d) => (d === 0 ? 'n/a' : `${((n / d) * 100).toFixed(0)}% (${n}/${d})`);
  console.log('\n── Live scores ──');
  console.log(`  language mirroring : ${pct(scores.language, scores.langTotal)}`);
  console.log(`  correct tool use   : ${pct(scores.tools, scores.toolTotal)}`);
  console.log(`  English tool query : ${pct(scores.englishQuery, scores.queryTotal)}`);
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail > 0 ? 1 : 0);
