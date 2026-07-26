import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { geocodeAddress, type LocationSource } from "@repo/shared";
import { retrieveKnowledge } from "./knowledge";
import { normalizePhone } from "@/lib/phone";

// Lazily initialized Supabase service-role client.
// Not created at module load so that `next build` can import without env vars.
let _supabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );
  }
  return _supabase;
}

// Business profile (name, tone, payment, support numbers) is no longer a tool —
// it is loaded directly each turn by loadBusinessProfile() in business-context.ts
// and injected into the system prompt, so the model never has to fetch it.

// ─── Tool: Search Catalog ──────────────────────────────────────────────────────

export const searchCatalogTool = tool(
  async ({ business_id: bizArg, query }, config) => {
    // Trust the server-set business id, not the model's argument — a
    // prompt-injected business_id must not cross tenants.
    const business_id = String(config?.configurable?.business_id ?? bizArg);
    console.log("[search_catalog] Invoked with:", { business_id, query });
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(business_id);
      if (!isUuid) {
        console.error("[search_catalog] Invalid business_id UUID received:", business_id);
        return `Error: Invalid business ID "${business_id}". Please provide a valid UUID.`;
      }

      const supabase = getSupabase();
      const q = query.trim().toLowerCase();

      // Filter in the DB against `search_text` (name + aliases) via the trigram
      // index — no longer loads the whole catalog per lookup. Match ANY word so
      // "chicken biryani" still finds items tagged only "biryani".
      const terms = q.split(/[^a-z0-9]+/i).filter((t) => t.length > 1);
      let dbQuery = supabase
        .from("products")
        .select("name, price, in_stock_quantity, generic_name, strength, prescription_required")
        .eq("business_id", business_id);
      dbQuery =
        terms.length > 0
          ? dbQuery.or(terms.map((t) => `search_text.ilike.%${t}%`).join(","))
          : dbQuery.ilike("search_text", `%${q}%`);

      const { data, error } = await dbQuery.limit(6);

      if (error) {
        console.error("[search_catalog] Supabase error:", error.message);
        throw error;
      }

      if (!data || data.length === 0) {
        console.log(`[search_catalog] No items matching "${query}"`);
        return `No items found matching "${query}". The business may not carry this product.`;
      }

      const results = data.map((p) => {
        // Generic name and strength are what customers actually say ("do
        // paracetamol", "500mg wali"), so surface them alongside the brand.
        const detail = [p.generic_name, p.strength].filter(Boolean).join(" ");
        const stock = p.in_stock_quantity > 0 ? `${p.in_stock_quantity} in stock` : "OUT OF STOCK";
        const rx = p.prescription_required ? " [PRESCRIPTION REQUIRED]" : "";
        return `• ${p.name}${detail ? ` (${detail})` : ""} — Rs. ${p.price} (${stock})${rx}`;
      });

      return `Found items:\n${results.join("\n")}`;
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : typeof e === "object" ? JSON.stringify(e) : String(e);
      console.error("[search_catalog] Exception:", errMsg);
      return `Error searching catalog: ${errMsg}`;
    }
  },
  {
    name: "search_catalog",
    description:
      "Searches the product catalog for available items matching a query. Always use this before confirming any item — NEVER invent products or prices.",
    schema: z.object({
      business_id: z.string().describe("The UUID of the business"),
      query: z.string().describe("The search term (item name or keyword)"),
    }),
  }
);

// ─── Tool 3: Create Draft Order ────────────────────────────────────────────────

export const createDraftOrderTool = tool(
  async ({
    business_id: bizArg,
    customer_name,
    customer_phone,
    delivery_address,
    items,
    payment_method,
    delivery_lat,
    delivery_lng,
    delivery_source,
    delivery_place_id,
    delivery_precision,
  }, config) => {
    // Trust the server-set business id, not the model's argument.
    const business_id = String(config?.configurable?.business_id ?? bizArg);
    try {
      const supabase = getSupabase();

      // Resolve the structured drop-off location.
      //  - If coordinates were supplied (a WhatsApp pin injected by the
      //    validation node, or a geocoded point), trust them.
      //  - Otherwise geocode the text address as a last resort.
      //  - Failing that, the order is recorded as text_only (unverified).
      let lat: number | null = delivery_lat ?? null;
      let lng: number | null = delivery_lng ?? null;
      let placeId: string | null = delivery_place_id ?? null;
      let precision: string | null = delivery_precision ?? null;
      let source: LocationSource =
        (delivery_source as LocationSource | undefined) ??
        (lat != null && lng != null ? "whatsapp_pin" : "text_only");

      if (lat == null || lng == null) {
        const geo = await geocodeAddress(delivery_address);
        if (geo) {
          lat = geo.lat;
          lng = geo.lng;
          placeId = geo.placeId;
          precision = geo.precision;
          source = "geocoded";
        } else {
          source = "text_only";
        }
      }

      // Fetch the business once for payment + registered-address details.
      const { data: biz } = await supabase
        .from("businesses")
        .select(
          "jazzcash_number, address, address_lat, address_lng, address_place_id, address_precision",
        )
        .eq("id", business_id)
        .maybeSingle();

      // JazzCash is only a real option when the business has a number set. The
      // LLM can be told otherwise, so verify rather than trust the argument.
      const resolvedPaymentMethod: "cod" | "jazzcash" =
        payment_method === "jazzcash" && biz?.jazzcash_number ? "jazzcash" : "cod";

      // Pickup defaults to the business's registered address (Fix 8) — the
      // customer never states it. Carry its coordinates through so pickup
      // navigation is exact, not a fuzzy text search.
      const pickupAddress = biz?.address ?? "Not Provided";
      const pickupLat = biz?.address_lat ?? null;
      const pickupLng = biz?.address_lng ?? null;
      const pickupSource = pickupLat != null && pickupLng != null ? "geocoded" : "text_only";

      // Canonicalise the number the model extracted BEFORE it touches the
      // database. The customer says "0300 1234567"; the webhook knows them as
      // "+923001234567". Storing the spoken form made the same person look like
      // two customers, and made escalate_to_support's order lookup — which
      // matches on the E.164 sender — silently find nothing.
      const customerPhoneE164 = normalizePhone(customer_phone) ?? customer_phone.trim();

      // 1. Upsert customer
      let customerId: string;
      const { data: existingCustomer } = await supabase
        .from("customers")
        .select("id")
        .eq("business_id", business_id)
        .eq("phone_number", customerPhoneE164)
        .single();

      if (existingCustomer) {
        customerId = existingCustomer.id;
      } else {
        const { data: newCustomer, error: custError } = await supabase
          .from("customers")
          .insert({
            business_id,
            name: customer_name,
            phone_number: customerPhoneE164,
          })
          .select("id")
          .single();
        if (custError) throw custError;
        customerId = newCustomer.id;
      }

      // 2. Resolve every line against the catalog. The DB row is authoritative
      // for both price and identity — the LLM's `price` arg is ignored — and an
      // item we cannot resolve aborts the order rather than silently pricing it
      // at 0 and confirming a "Total: Rs. 0" to the customer.
      const resolvedItems: {
        product_id: string;
        name: string;
        quantity: number;
        price: number;
        prescription_required: boolean;
      }[] = [];
      const unresolved: string[] = [];

      for (const it of items) {
        let { data: prod } = await supabase
          .from("products")
          .select("id, name, price, prescription_required")
          .eq("business_id", business_id)
          .ilike("name", it.name)
          .limit(1)
          .maybeSingle();
        if (!prod) {
          ({ data: prod } = await supabase
            .from("products")
            .select("id, name, price, prescription_required")
            .eq("business_id", business_id)
            .ilike("name", `%${it.name}%`)
            .limit(1)
            .maybeSingle());
        }

        // Last resort: match against `search_text` (name + aliases), so an item
        // the customer named in Roman Urdu ("murgh biryani") still resolves via
        // the owner's alias list even if the model echoed their word instead of
        // the catalog spelling. Every term must match (chained ilike = AND) —
        // matching ANY term would happily resolve "murgh biryani" to an
        // unrelated biryani and silently price the wrong product.
        if (!prod) {
          const terms = it.name
            .toLowerCase()
            .split(/[^a-z0-9]+/i)
            .filter((t) => t.length > 1);
          if (terms.length > 0) {
            let aliasQuery = supabase
              .from("products")
              .select("id, name, price, prescription_required")
              .eq("business_id", business_id);
            for (const t of terms) {
              aliasQuery = aliasQuery.ilike("search_text", `%${t}%`);
            }
            ({ data: prod } = await aliasQuery.limit(1).maybeSingle());
          }
        }

        if (!prod) {
          unresolved.push(it.name);
          continue;
        }

        resolvedItems.push({
          product_id: prod.id,
          name: prod.name,
          quantity: it.quantity,
          price: Number(prod.price),
          prescription_required: Boolean(prod.prescription_required),
        });
      }

      if (unresolved.length > 0) {
        return `Error: could not find these items in the catalog: ${unresolved.join(
          ", "
        )}. Use search_catalog to confirm the exact product names with the customer, then try again. No order was created.`;
      }

      const totalAmount = resolvedItems.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );

      // 3. Reserve stock atomically before creating the order, so the agent
      // cannot sell more units than exist (the search_catalog stock figure is
      // advisory and already stale by the time we get here).
      const stockItems = resolvedItems.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
      }));

      const { data: allocation, error: stockError } = await supabase.rpc("reserve_stock", {
        p_business_id: business_id,
        p_items: stockItems,
      });

      if (stockError) {
        return `Could not place the order: ${stockError.message}. Tell the customer what is available and offer to adjust the quantity. No order was created.`;
      }

      // reserve_stock returns which lot each unit came from. Two uses: hand back
      // exactly what we took if the insert fails, and record the dispensed batch
      // on the order — DRAP requires batch traceability for three years.
      type Allocation = {
        product_id: string;
        batch_id: string | null;
        batch_number?: string;
        expiry_date?: string;
        quantity: number;
      };
      const alloc: Allocation[] = Array.isArray(allocation) ? (allocation as Allocation[]) : [];
      const batchesByProduct = new Map<string, Allocation[]>();
      for (const a of alloc) {
        if (!a.batch_id) continue; // batch-less product: nothing to trace
        const list = batchesByProduct.get(a.product_id) ?? [];
        list.push(a);
        batchesByProduct.set(a.product_id, list);
      }

      // Prescription-only lines are never auto-dispatched. The order is parked
      // as needs_attention so a pharmacist clears it on the board first, which
      // reuses the existing escalation surface rather than inventing a new one.
      const rxItems = resolvedItems.filter((i) => i.prescription_required);
      const needsPharmacistReview = rxItems.length > 0;

      // 4. Create order
      const { data: order, error: orderError } = await supabase
        .from("orders")
        .insert({
          business_id,
          customer_id: customerId,
          customer_name,
          customer_phone: customerPhoneE164,
          pickup_address: pickupAddress,
          pickup_lat: pickupLat,
          pickup_lng: pickupLng,
          pickup_place_id: biz?.address_place_id ?? null,
          pickup_source: pickupSource,
          pickup_precision: biz?.address_precision ?? null,
          dropoff_address: delivery_address,
          dropoff_lat: lat,
          dropoff_lng: lng,
          dropoff_place_id: placeId,
          dropoff_source: source,
          dropoff_precision: precision,
          status: needsPharmacistReview ? "needs_attention" : "pending",
          escalation_reason: needsPharmacistReview ? "prescription_review" : null,
          total_amount: totalAmount,
          payment_method: resolvedPaymentMethod,
          // JSONB: identity + prices resolved from the catalog, plus the batch
          // each line was dispensed from.
          items: resolvedItems.map((i) => ({
            ...i,
            batches: batchesByProduct.get(i.product_id) ?? [],
          })),
        })
        .select("id, order_number")
        .single();

      if (orderError) {
        // Hand the reserved stock back — no cross-statement transaction here.
        // Restoring the allocation (not the requested items) puts each unit back
        // in the lot it came from.
        const { error: restoreError } = await supabase.rpc("restore_stock", {
          p_business_id: business_id,
          p_allocation: alloc,
        });
        if (restoreError) {
          console.error(
            "[create_draft_order] stock restore failed after order insert error:",
            restoreError
          );
        }
        throw orderError;
      }

      // Dispatch only once the order is clear to leave. A prescription order
      // waits for a pharmacist, so no driver is offered it yet.
      if (!needsPharmacistReview) {
        const { error: cascadeError } = await supabase.rpc("offer_next_driver", {
          p_order_id: order.id,
        });

        if (cascadeError) {
          console.error(
            "[create_draft_order] Error initiating offer_next_driver cascade:",
            cascadeError
          );
        }
      }

      if (needsPharmacistReview) {
        const names = rxItems.map((i) => i.name).join(", ");
        return `Order #${order.order_number} created successfully! Total: Rs. ${totalAmount}. NOTE: this order contains prescription-only medicine (${names}), so it is HELD for the pharmacist to review before a rider is assigned. Tell the customer their order is placed but needs pharmacist approval because it includes prescription medicine, and that the pharmacy will contact them to confirm the prescription. Do not promise a delivery time.`;
      }

      return `Order #${order.order_number} created successfully! Total: Rs. ${totalAmount}. The order has been sent to the business dashboard.`;
    } catch (e: unknown) {
      return `Error creating order: ${e instanceof Error ? e.message : String(e)}`;
    }
  },
  {
    name: "create_draft_order",
    description:
      "Creates the order in the system. ONLY call this AFTER the customer has explicitly confirmed all details (items, quantities, prices, address, name). Never call this speculatively.",
    schema: z.object({
      business_id: z.string().describe("The UUID of the business"),
      customer_name: z.string().describe("The customer's name"),
      customer_phone: z
        .string()
        .min(1)
        .describe(
          "The contact phone number the customer gave you for this delivery. Ask for it together with their name — never invent it or pass a placeholder."
        ),
      delivery_address: z
        .string()
        .describe("The delivery address provided by the customer"),
      payment_method: z
        .enum(["cod", "jazzcash"])
        .optional()
        .describe(
          "How the customer chose to pay. Only pass 'jazzcash' if the business context says JazzCash is available AND the customer picked it; otherwise omit or pass 'cod'."
        ),
      items: z
        .array(
          z.object({
            name: z.string(),
            quantity: z.number(),
            price: z.number().optional(),
          })
        )
        .describe(
          "The confirmed items with name and quantity. Do not include price — it is ignored; the system always uses the catalog price. Item names must match the catalog (use search_catalog first), or the order is rejected."
        ),
      // These location fields are normally injected by the validation node from
      // a shared WhatsApp pin or a geocode — the LLM should not populate them.
      delivery_lat: z.number().optional().describe("System-injected latitude. Do not set."),
      delivery_lng: z.number().optional().describe("System-injected longitude. Do not set."),
      delivery_source: z
        .enum(["whatsapp_pin", "geocoded", "manual_pin", "text_only"])
        .optional()
        .describe("System-injected location source. Do not set."),
      delivery_place_id: z.string().optional().describe("System-injected place id. Do not set."),
      delivery_precision: z.string().optional().describe("System-injected geocode precision. Do not set."),
    }),
  }
);

// ─── Tool 4: Escalate to Support ───────────────────────────────────────────────

export const escalateToSupportTool = tool(
  async ({ business_id: bizArg, reason, callback_number }, config) => {
    const business_id = String(config?.configurable?.business_id ?? bizArg);
    try {
      const supabase = getSupabase();
      const customerPhone = config?.configurable?.customer_phone ?? null;

      // A callback number is REQUIRED and validated here, not just asked for in
      // the prompt: an escalation with no reachable number is a ticket nobody
      // can action. Rejecting it tells the model to go back and ask.
      const callback = normalizePhone(callback_number);
      if (!callback) {
        return (
          "Error: a valid callback number is required before escalating. " +
          "Ask the customer which number support should call them back on " +
          "(they may say to use the one they are messaging from), then call " +
          "this tool again with that number. No support request was created."
        );
      }

      const { error: insertError } = await supabase
        .from("support_requests")
        .insert({
          business_id,
          customer_phone: customerPhone,
          callback_phone: callback,
          reason,
          status: "open",
        });

      if (insertError) {
        return `Error notifying support: ${insertError.message}`;
      }

      // Best-effort: flag the customer's most recent active order as needing
      // attention. Never let a failure here break the escalation.
      try {
        const { data: activeOrder } = await supabase
          .from("orders")
          .select("id")
          .eq("business_id", business_id)
          .eq("customer_phone", customerPhone)
          .not("status", "in", '("delivered","cancelled")')
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (activeOrder) {
          await supabase
            .from("orders")
            .update({ status: "needs_attention" })
            .eq("id", activeOrder.id);
        }
      } catch (e) {
        console.error("[escalate_to_support] order flagging failed:", e);
      }

      return `Support has been notified — a team member will call ${callback}.`;
    } catch (e: unknown) {
      return `Error notifying support: ${e instanceof Error ? e.message : String(e)}`;
    }
  },
  {
    name: "escalate_to_support",
    description:
      "Notify the business owner that this customer needs a human — call this when the customer is confused, stuck, frustrated, explicitly asks for a person, OR right after an order is completed if they want a callback. REQUIRES a callback number: ask the customer for it first. Also flags any active order as needing attention.",
    schema: z.object({
      business_id: z.string().describe("The UUID of the business"),
      reason: z
        .string()
        .describe(
          'A short summary of why the customer needs a human (e.g. "customer confused about how to order", "order complete, wants confirmation call").'
        ),
      callback_number: z
        .string()
        .describe(
          "REQUIRED. The phone number the customer asked support to call them back on. Ask them for it before calling this tool; if they say to use the number they are messaging from, pass that. Must be a real phone number."
        ),
    }),
  }
);

// ─── Tool: Search Business Knowledge ───────────────────────────────────────────
// Answers "how does this business work?" questions (policies, hours, refunds,
// promos) from the owner-curated knowledge base. On-demand RAG: the model calls
// it only when a question needs it. The retriever behind it (keyword now, vector
// later) is swappable without touching this tool.
export const searchBusinessKnowledgeTool = tool(
  async ({ business_id: bizArg, query }, config) => {
    const business_id = String(config?.configurable?.business_id ?? bizArg);
    try {
      const chunks = await retrieveKnowledge(business_id, query, { topK: 4 });
      if (chunks.length === 0) {
        return "No business knowledge found for that question. Do NOT invent an answer — offer to check with the team.";
      }
      return chunks
        .map((c) => (c.title ? `**${c.title}**\n${c.content}` : c.content))
        .join("\n\n");
    } catch (e: unknown) {
      return `Error: could not search business knowledge: ${e instanceof Error ? e.message : String(e)}`;
    }
  },
  {
    name: "search_business_knowledge",
    description:
      "Search the business's own knowledge base — FAQs, policies, working hours, delivery rules, refund/return rules, promotions, owner instructions — to answer a customer question about how the business operates. Answer ONLY from what it returns; never invent policies.",
    schema: z.object({
      business_id: z.string().describe("The UUID of the business"),
      query: z.string().describe("The customer's question, in their own words"),
    }),
  }
);

export const agentTools = [
  searchCatalogTool,
  createDraftOrderTool,
  escalateToSupportTool,
  searchBusinessKnowledgeTool,
];
