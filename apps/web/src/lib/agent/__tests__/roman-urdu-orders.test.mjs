/**
 * Roman-Urdu ordering — live end-to-end agent test.
 *
 * Drives the REAL LangGraph agent (real Gemini, real Supabase, real Postgres
 * checkpointer) through a complete Roman-Urdu conversation for two business
 * types — a pharmacy and a restaurant — and asserts that a correctly priced
 * order lands in the database.
 *
 * What it is actually guarding, beyond "an order got created":
 *   1. Roman-Urdu comprehension — quantities written as words ("do", "teen"),
 *      items named in Urdu ("murgh biryani"), address and name in one message.
 *   2. Rule 1 of the system prompt — the catalog's English name is what reaches
 *      create_draft_order, never the customer's Roman-Urdu word. This is the
 *      failure that silently prices the wrong product, so it is asserted on the
 *      stored order rows rather than on the chat text.
 *   3. Language mirroring — the agent replies in Roman Urdu, not English.
 *
 * This is an integration test: it costs LLM tokens, writes real rows, and takes
 * minutes. It self-skips unless the credentials are present, so `vitest run`
 * stays green on a machine without them.
 *
 *   Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, DATABASE_URL,
 *             and GOOGLE_API_KEY (or AGENT_MODEL_PROVIDER=ollama).
 *
 * Both scenarios are seeded and then conversed with CONCURRENTLY, so the wall
 * clock is one conversation, not two — and each turn short-circuits the moment
 * the order row appears rather than running a fixed script to the end.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { HumanMessage } from "@langchain/core/messages";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The repo keeps its secrets in the monorepo-root .env.local; an app-level
// .env.local is also honoured if someone adds one. dotenv does not overwrite
// variables that are already set, so the app-level file wins where both define
// the same key, and a real shell environment wins over both.
for (const rel of ["../../../../.env.local", "../../../../../../.env.local"]) {
  dotenv.config({ path: path.resolve(__dirname, rel) });
}

// ─── Environment gate ─────────────────────────────────────────────────────────

const MISSING = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
  "DATABASE_URL",
].filter((k) => !process.env[k]);

const HAS_MODEL =
  (process.env.AGENT_MODEL_PROVIDER || "gemini").toLowerCase() === "ollama" ||
  Boolean(process.env.GOOGLE_API_KEY);

// Opt-in, not credentials-in. Credentials are present on any developer machine,
// and this suite spends LLM calls and writes rows to the real project — it must
// not fire as a side effect of a plain `npm test`.
//
//   RUN_LIVE_AGENT_TESTS=1 npx vitest run src/lib/agent/__tests__/roman-urdu-orders.test.mjs
const OPTED_IN = ["1", "true", "yes"].includes(
  String(process.env.RUN_LIVE_AGENT_TESTS || "").toLowerCase(),
);

const CAN_RUN = OPTED_IN && MISSING.length === 0 && HAS_MODEL;

const SKIP_REASON = !OPTED_IN
  ? "set RUN_LIVE_AGENT_TESTS=1 to run this live agent suite"
  : `missing ${[...MISSING, ...(HAS_MODEL ? [] : ["GOOGLE_API_KEY"])].join(", ")}`;

/** Give a whole conversation room: several LLM round-trips plus tool calls. */
const CONVERSATION_TIMEOUT_MS = 5 * 60_000;
/** Hard stop so a confused agent cannot loop forever burning tokens. */
const MAX_TURNS = 8;

const RUN_ID = Math.random().toString(36).slice(2, 8);

// ─── Scenarios ────────────────────────────────────────────────────────────────
//
// Prices live here and expected totals are derived from them, so a price edit
// can never leave a stale hard-coded total silently passing.

const scenarios = [
  {
    key: "pharmacy",
    label: "Pharmacy — professional tone, COD only",
    business: {
      name: `Sehat Pharmacy ${RUN_ID}`,
      business_type: "pharmacy",
      address: "Main Boulevard, Gulberg III, Lahore",
      // No jazzcash_number: the prompt must then state COD rather than offering
      // a choice, so this scenario also covers the COD-only branch.
      jazzcash_number: null,
    },
    products: [
      {
        name: "Panadol Extra",
        price: 250,
        // Aliases are what let a Roman-Urdu word resolve to the English catalog
        // row (products.search_text is generated from name + metadata.aliases).
        aliases: "panadol dawai bukhar sar dard tablet goli",
      },
      { name: "Cough Syrup", price: 420, aliases: "khansi sharbat syrup" },
    ],
    // Front-loaded opening: the prompt (Rule 3) requires all four facts to be
    // extracted from one message rather than re-asked one at a time.
    opening:
      "assalam o alaikum, mujhe do Panadol Extra aur aik cough syrup chahiye. " +
      "mera naam Ayesha Khan hai, number 03001234567, aur pata House 12, Street 4, Gulberg III, Lahore",
    customerPhone: "+923001234567",
    expectedItems: [
      { name: "Panadol Extra", quantity: 2 },
      { name: "Cough Syrup", quantity: 1 },
    ],
    expectedPayment: "cod",
    replies: {
      identity: "mera naam Ayesha Khan hai aur number 03001234567 hai",
      name: "Ayesha Khan",
      phone: "03001234567",
      address: "House 12, Street 4, Gulberg III, Lahore",
      payment: "cash on delivery theek hai",
    },
  },
  {
    key: "restaurant",
    label: "Restaurant — casual tone, JazzCash offered",
    business: {
      name: `Lahori Zaiqa ${RUN_ID}`,
      business_type: "restaurant",
      address: "Commercial Area, Model Town, Lahore",
      // Present, so the agent is obliged to offer the COD / JazzCash choice.
      jazzcash_number: "03009876543",
    },
    products: [
      { name: "Chicken Biryani", price: 450, aliases: "murgh biryani chawal" },
      { name: "Zinger Burger", price: 550, aliases: "burger zinger chicken burger" },
    ],
    // Quantities as Urdu words ("teen", "do") and the item named in Urdu
    // ("murgh biryani") — the two things an English-only agent gets wrong.
    opening:
      "salam bhai, teen murgh biryani aur do zinger burger bhej dein. " +
      "naam Bilal Ahmed, number 03211234567, pata Flat 3B, Model Town Link Road, Lahore",
    customerPhone: "+923211234567",
    expectedItems: [
      { name: "Chicken Biryani", quantity: 3 },
      { name: "Zinger Burger", quantity: 2 },
    ],
    expectedPayment: "cod",
    replies: {
      identity: "naam Bilal Ahmed, number 03211234567",
      name: "Bilal Ahmed",
      phone: "03211234567",
      address: "Flat 3B, Model Town Link Road, Lahore",
      payment: "cash on delivery kar dein",
    },
  },
];

for (const s of scenarios) {
  s.expectedTotal = s.expectedItems.reduce((sum, item) => {
    const product = s.products.find((p) => p.name === item.name);
    return sum + product.price * item.quantity;
  }, 0);
}

// ─── Roman-Urdu helpers ───────────────────────────────────────────────────────

/**
 * Common Roman-Urdu function words. Deliberately function words, not content
 * words: a product name or an address would otherwise make an all-English reply
 * look Urdu. Matched as whole words so "kar" does not fire inside "market".
 */
const ROMAN_URDU_MARKERS = [
  /\bhai\b/i, /\bhain\b/i, /\baap\b/i, /\bka\b/i, /\bki\b/i, /\bke\b/i,
  /\bkar\b/i, /\bkar(o|un|en|ein)\b/i, /\bdein\b/i, /\bden\b/i, /\bmein\b/i,
  /\bkya\b/i, /\btheek\b/i, /\bthik\b/i, /\bji\b/i, /\bhaan\b/i, /\bho\b/i,
  /\bshukriya\b/i, /\bbhej\b/i, /\bchahiye\b/i, /\bnahi(n)?\b/i, /\bapna\b/i,
];

function romanUrduScore(text) {
  return ROMAN_URDU_MARKERS.filter((re) => re.test(text)).length;
}

/**
 * A deterministic Roman-Urdu "customer".
 *
 * The agent asks one question per message (Rule 2), so rather than a fixed
 * script — which desynchronises the moment the model asks in a different order
 * — this answers whatever was actually asked. Order matters: a confirmation
 * summary also contains the address and the payment method, so the confirm
 * branch has to be tested first.
 */
function nextCustomerReply(agentText, s) {
  const t = agentText.toLowerCase();

  // Payment is tested BEFORE confirmation, and deliberately so. When a business
  // has JazzCash configured the agent asks "which payment method?" in the same
  // breath as "…and I'll confirm the order" — answering the confirm branch
  // there deadlocks: it re-asks for payment and the customer keeps saying yes.
  // Only a genuine *choice* counts, so a COD-only summary that merely states
  // "Payment method: Cash on Delivery" still falls through to confirm.
  const offersPaymentChoice =
    /which payment|payment method would|payment.*prefer|prefer.*payment/i.test(t) ||
    /(cod|cash on delivery)\s*(or|\/)\s*jazzcash|jazzcash\s*(or|\/)\s*(cod|cash on delivery)/i.test(t) ||
    /reply with[^.]*\b(cod|jazzcash)\b/i.test(t) ||
    /let me know[^.]*\b(cod|jazzcash)\b/i.test(t);

  if (offersPaymentChoice) return s.replies.payment;

  if (/confirm|shall i|kar\s?d(u|oo)n|place the order|order kar/i.test(t)) {
    return "haan ji, confirm kar dein";
  }
  if (/jazzcash|cash on delivery|\bcod\b|payment|adaigi|paise/i.test(t)) {
    return s.replies.payment;
  }
  if (/address|pata|kahan|deliver/i.test(t)) {
    return s.replies.address;
  }
  // Name and contact number are the one pair the prompt asks for together.
  if (/(naam|name)/i.test(t) && /(number|nambar|phone|raabta|contact)/i.test(t)) {
    return s.replies.identity;
  }
  if (/naam|name/i.test(t)) return s.replies.name;
  if (/number|nambar|phone|raabta|contact/i.test(t)) return s.replies.phone;

  // Anything else (a clarification, an upsell): a neutral Urdu acknowledgement
  // that is NOT a confirmation — the prompt treats a bare "acha" as an
  // acknowledgement, so this must not accidentally place the order.
  return "ji, bas itna hi chahiye";
}

// ─── Supabase seeding / teardown ──────────────────────────────────────────────

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY,
    { auth: { persistSession: false } },
  );
}

async function seedScenario(sb, orgId, s) {
  const { data: business, error: bizErr } = await sb
    .from("businesses")
    .insert({
      organization_id: orgId,
      name: s.business.name,
      business_type: s.business.business_type,
      address: s.business.address,
      jazzcash_number: s.business.jazzcash_number,
      // UNIQUE across the table — keep it clearly synthetic and per-run.
      twilio_number: `whatsapp:+1999${RUN_ID}${s.key === "pharmacy" ? "1" : "2"}`,
    })
    .select("id")
    .single();
  if (bizErr) throw new Error(`seed business (${s.key}): ${bizErr.message}`);

  const { error: prodErr } = await sb.from("products").insert(
    s.products.map((p) => ({
      business_id: business.id,
      name: p.name,
      price: p.price,
      // Stock has to clear reserve_stock() for the quantities ordered.
      in_stock_quantity: 100,
      metadata: { aliases: p.aliases },
    })),
  );
  if (prodErr) throw new Error(`seed products (${s.key}): ${prodErr.message}`);

  return business.id;
}

/** The order this conversation produced, or null while it has not appeared. */
async function findOrder(sb, businessId, phone) {
  let query = sb
    .from("orders")
    .select("id, order_number, status, total_amount, payment_method, items, customer_name, customer_phone, dropoff_address")
    .eq("business_id", businessId);
  if (phone) {
    query = query.eq("customer_phone", phone);
  }
  const { data } = await query
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

// ─── Conversation runner ──────────────────────────────────────────────────────

async function runConversation(graph, sb, s, businessId) {
  const config = {
    configurable: {
      thread_id: `romanurdu:${RUN_ID}:${s.key}`,
      business_id: businessId,
      customer_phone: s.customerPhone,
    },
  };

  const transcript = [];
  let message = s.opening;
  let previousReply = null;

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const result = await graph.invoke(
      {
        messages: [new HumanMessage({ content: message })],
        business_id: businessId,
        customer_phone: s.customerPhone,
      },
      config,
    );

    const reply = String(result.messages.at(-1)?.content ?? "");
    transcript.push({ turn, customer: message, agent: reply });

    // Stop as soon as the order exists — no point spending turns after that.
    const order = await findOrder(sb, businessId, s.customerPhone);
    if (order) return { transcript, order, stalled: false };

    // The agent repeating itself verbatim means the conversation is stuck —
    // either it is waiting on something the responder never supplies, or it is
    // looping. Bail out now: the remaining turns would only burn tokens and
    // bury the diagnosis under identical messages.
    if (previousReply !== null && reply.trim() === previousReply.trim()) {
      return { transcript, order: null, stalled: true };
    }
    previousReply = reply;

    message = nextCustomerReply(reply, s);
  }

  return {
    transcript,
    order: await findOrder(sb, businessId, s.customerPhone),
    stalled: false,
  };
}

// ─── Suite ────────────────────────────────────────────────────────────────────

const suite = CAN_RUN ? describe : describe.skip;

suite(`Roman-Urdu ordering — live agent${CAN_RUN ? "" : ` [skipped: ${SKIP_REASON}]`}`, () => {
  const results = {};
  let sb;
  let orgId;
  const businessIds = {};

  beforeAll(async () => {
    sb = admin();

    const { data: org, error: orgErr } = await sb
      .from("organizations")
      .insert({
        name: `Roman Urdu Test Org ${RUN_ID}`,
        slug: `roman-urdu-test-${RUN_ID}`,
      })
      .select("id")
      .single();
    if (orgErr) throw new Error(`seed org: ${orgErr.message}`);
    orgId = org.id;

    for (const s of scenarios) {
      businessIds[s.key] = await seedScenario(sb, orgId, s);
    }

    // Imported here, not at module scope: getAppGraph() opens a Postgres pool
    // and runs checkpointer.setup(), which must not happen when the suite skips.
    const { getAppGraph } = await import("../graph");
    const graph = await getAppGraph();

    // Both conversations at once — the two businesses are independent, so this
    // costs one conversation of wall clock instead of two.
    const settled = await Promise.all(
      scenarios.map((s) =>
        runConversation(graph, sb, s, businessIds[s.key]).then(
          (r) => ({ key: s.key, ...r }),
          (err) => ({ key: s.key, transcript: [], order: null, error: err }),
        ),
      ),
    );

    for (const r of settled) results[r.key] = r;
  }, CONVERSATION_TIMEOUT_MS);

  afterAll(async () => {
    if (!sb || !orgId) return;

    // Children first: orders and products do not all cascade from the org.
    for (const businessId of Object.values(businessIds)) {
      if (!businessId) continue;
      const { data: orders } = await sb.from("orders").select("id").eq("business_id", businessId);
      for (const o of orders ?? []) {
        await sb.from("order_offers").delete().eq("order_id", o.id);
      }
      await sb.from("orders").delete().eq("business_id", businessId);
      await sb.from("support_requests").delete().eq("business_id", businessId);
      await sb.from("customers").delete().eq("business_id", businessId);
      await sb.from("products").delete().eq("business_id", businessId);
      await sb.from("businesses").delete().eq("id", businessId);
    }
    await sb.from("organizations").delete().eq("id", orgId);

    // Best-effort: drop this run's checkpoint rows so repeated runs do not grow
    // the checkpointer tables without bound. Never fail teardown over it.
    try {
      const { Pool } = await import("pg");
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      const prefix = `romanurdu:${RUN_ID}:%`;
      for (const table of ["checkpoint_writes", "checkpoint_blobs", "checkpoints"]) {
        await pool.query(`DELETE FROM ${table} WHERE thread_id LIKE $1`, [prefix]).catch(() => {});
      }
      await pool.end();
    } catch {
      // pg missing or schema differs — the rows are harmless test data.
    }
  }, 120_000);

  for (const s of scenarios) {
    describe(s.label, () => {
      it("creates the order from a Roman-Urdu conversation", () => {
        const r = results[s.key];
        if (r?.error) throw r.error;

        // A failed conversation is far easier to debug with the transcript than
        // with a bare "expected object, got null".
        expect(
          r?.order,
          `no order after ${r?.transcript.length ?? 0} turns` +
            (r?.stalled ? " (agent repeated itself — conversation stalled)" : "") +
            ":\n" +
            (r?.transcript ?? [])
              .map((t) => `  [${t.turn}] customer: ${t.customer}\n      agent: ${t.agent}`)
              .join("\n"),
        ).toBeTruthy();

        // create_draft_order kicks off offer_next_driver, and these throwaway
        // businesses have no drivers — so the cascade immediately flags the
        // order needs_attention. Both states mean "the order was written
        // correctly"; dispatch itself is covered by the cascade tests, not here.
        expect(["pending", "needs_attention"]).toContain(r.order.status);
        expect(r.order.customer_phone).toBeTruthy();
        // "test-sender" is the agent-test placeholder; validateExtraction is
        // supposed to intercept it before an order is ever written.
        expect(r.order.customer_phone).not.toBe("test-sender");
        expect(String(r.order.dropoff_address || "").trim()).not.toBe("");
      });

      it("resolves Urdu item words to the exact catalog names and quantities", () => {
        const order = results[s.key]?.order;
        expect(order).toBeTruthy();

        const got = (order.items ?? [])
          .map((i) => ({ name: i.name, quantity: i.quantity }))
          .sort((a, b) => a.name.localeCompare(b.name));
        const want = [...s.expectedItems].sort((a, b) => a.name.localeCompare(b.name));

        // Exact English catalog spelling — never the customer's "murgh biryani".
        expect(got).toEqual(want);
      });

      it("prices the order from the catalog, not from the model", () => {
        const order = results[s.key]?.order;
        expect(order).toBeTruthy();
        expect(Number(order.total_amount)).toBe(s.expectedTotal);

        for (const line of order.items ?? []) {
          const product = s.products.find((p) => p.name === line.name);
          expect(Number(line.price)).toBe(product.price);
        }
      });

      it("settles on a payment method the business actually supports", () => {
        const order = results[s.key]?.order;
        expect(order).toBeTruthy();
        expect(order.payment_method).toBe(s.expectedPayment);
      });

      it("replies in Roman Urdu rather than switching to English", () => {
        const r = results[s.key];
        expect(r?.transcript.length).toBeGreaterThan(0);

        const agentText = r.transcript.map((t) => t.agent).join("\n");
        // Three distinct function-word markers across the conversation: enough
        // that an all-English reply fails, loose enough to survive the spelling
        // variation the prompt explicitly tolerates.
        expect(
          romanUrduScore(agentText),
          `agent did not mirror Roman Urdu:\n${agentText}`,
        ).toBeGreaterThanOrEqual(3);
      });

      it("keeps catalog product names untranslated in the reply", () => {
        const r = results[s.key];
        const agentText = r.transcript.map((t) => t.agent).join("\n").toLowerCase();
        // Rule: "Never translate a product name" — the English name must appear
        // verbatim somewhere in the conversation, even inside an Urdu sentence.
        for (const item of s.expectedItems) {
          expect(agentText, `product name "${item.name}" never appeared verbatim`).toContain(
            item.name.toLowerCase(),
          );
        }
      });
    });
  }
});
