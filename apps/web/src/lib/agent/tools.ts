import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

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

// ─── Tool 1: Fetch Business Context ────────────────────────────────────────────

export const fetchBusinessContextTool = tool(
  async ({ business_id }) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from("businesses")
        .select("name, business_type, phone, address")
        .eq("id", business_id)
        .single();

      if (error) throw error;
      if (!data) return JSON.stringify({ error: "Business not found" });

      // Map business_type to a conversational tone
      let tone = "friendly";
      const bType = (data.business_type || "general").toLowerCase();
      if (bType === "restaurant") tone = "casual";
      else if (bType === "pharmacy") tone = "professional";

      return JSON.stringify({
        name: data.name,
        type: data.business_type || "general",
        tone,
        phone: data.phone || null,
        address: data.address || null,
      });
    } catch (e: unknown) {
      return JSON.stringify({
        error: `Failed to fetch business context: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  },
  {
    name: "fetch_business_context",
    description:
      "Fetches the business name, type, and tone from the database. Call this at the start of a new conversation to adapt your persona.",
    schema: z.object({
      business_id: z.string().describe("The UUID of the business"),
    }),
  }
);

// ─── Tool 2: Search Catalog ────────────────────────────────────────────────────

export const searchCatalogTool = tool(
  async ({ business_id, query }) => {
    console.log("[search_catalog] Invoked with:", { business_id, query });
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(business_id);
      if (!isUuid) {
        console.error("[search_catalog] Invalid business_id UUID received:", business_id);
        return `Error: Invalid business ID "${business_id}". Please provide a valid UUID.`;
      }

      const supabase = getSupabase();
      const { data, error } = await supabase
        .from("products")
        .select("id, name, price, in_stock_quantity, metadata")
        .eq("business_id", business_id);

      if (error) {
        console.error("[search_catalog] Supabase error:", error.message);
        throw error;
      }

      if (!data || data.length === 0) {
        console.log("[search_catalog] No products found for business_id:", business_id);
        return `No items found matching "${query}". The business may not carry this product.`;
      }

      const q = query.trim().toLowerCase();
      const filtered = data.filter((p) => {
        const nameMatch = p.name.toLowerCase().includes(q);
        const meta = (p.metadata ?? {}) as Record<string, unknown>;
        const rawAliases = meta.aliases ?? meta.alias;
        const aliases: string[] = Array.isArray(rawAliases)
          ? rawAliases.map(String)
          : typeof rawAliases === "string" && rawAliases.trim()
          ? rawAliases.split(",").map((s) => s.trim())
          : [];
        const aliasMatch = aliases.some((a) => a.toLowerCase().includes(q));
        return nameMatch || aliasMatch;
      });

      console.log(`[search_catalog] Filtered ${filtered.length}/${data.length} items matching "${query}"`);

      if (filtered.length === 0) {
        return `No items found matching "${query}". The business may not carry this product.`;
      }

      const results = filtered.slice(0, 5).map(
        (p) =>
          `• ${p.name} — Rs. ${p.price} (${p.in_stock_quantity > 0 ? `${p.in_stock_quantity} in stock` : "OUT OF STOCK"})`
      );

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
  async ({ business_id, customer_name, customer_phone, delivery_address, items }) => {
    try {
      const supabase = getSupabase();

      // 1. Upsert customer
      let customerId: string;
      const { data: existingCustomer } = await supabase
        .from("customers")
        .select("id")
        .eq("business_id", business_id)
        .eq("phone_number", customer_phone)
        .single();

      if (existingCustomer) {
        customerId = existingCustomer.id;
      } else {
        const { data: newCustomer, error: custError } = await supabase
          .from("customers")
          .insert({
            business_id,
            name: customer_name,
            phone_number: customer_phone,
          })
          .select("id")
          .single();
        if (custError) throw custError;
        customerId = newCustomer.id;
      }

      // 2. Resolve unit prices from the catalog. LLMs don't reliably carry the
      // price through tool args (and the DB price is authoritative anyway), so
      // any missing price is looked up by product name for this business.
      const resolvedItems: { name: string; quantity: number; price: number }[] = [];
      for (const it of items) {
        let price = typeof it.price === "number" ? it.price : undefined;
        if (price === undefined) {
          let { data: prod } = await supabase
            .from("products")
            .select("price")
            .eq("business_id", business_id)
            .ilike("name", it.name)
            .limit(1)
            .maybeSingle();
          if (!prod) {
            ({ data: prod } = await supabase
              .from("products")
              .select("price")
              .eq("business_id", business_id)
              .ilike("name", `%${it.name}%`)
              .limit(1)
              .maybeSingle());
          }
          price = prod ? Number(prod.price) : 0;
        }
        resolvedItems.push({ name: it.name, quantity: it.quantity, price });
      }

      const totalAmount = resolvedItems.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );

      // 3. Create order with status 'draft'
      const { data: order, error: orderError } = await supabase
        .from("orders")
        .insert({
          business_id,
          customer_id: customerId,
          customer_name,
          customer_phone,
          dropoff_address: delivery_address,
          status: "pending",
          total_amount: totalAmount,
          items: resolvedItems, // JSONB (prices resolved from catalog)
        })
        .select("id, order_number")
        .single();

      if (orderError) throw orderError;

      // 4. Auto-assign the least loaded driver
      const { error: assignErr } = await supabase.rpc(
        "assign_least_loaded_driver",
        { p_order_id: order.id }
      );
      if (assignErr) {
        console.error("[create_draft_order] auto-assign failed:", assignErr);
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
      customer_phone: z.string().describe("The customer's phone number"),
      delivery_address: z
        .string()
        .describe("The delivery address provided by the customer"),
      items: z
        .array(
          z.object({
            name: z.string(),
            quantity: z.number(),
            price: z.number().optional(),
          })
        )
        .describe(
          "The confirmed items with name and quantity. Unit price is optional — the system resolves it from the catalog, so you do not need to include it."
        ),
    }),
  }
);

export const agentTools = [
  fetchBusinessContextTool,
  searchCatalogTool,
  createDraftOrderTool,
];
