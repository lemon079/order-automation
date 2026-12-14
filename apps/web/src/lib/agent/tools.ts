import { createHash } from "node:crypto";
import { tool } from "@langchain/core/tools";
import type { RunnableConfig } from "@langchain/core/runnables";
import { z } from "zod";
import { geocodeAddress, type Json, type LocationSource } from "@repo/shared";
import { normalizePhone } from "@/lib/phone";
import { isThrottledShared, recordAttemptShared } from "@/lib/auth/driver-auth";
import { retrieveKnowledge } from "./knowledge";
import { getServiceSupabase } from "./supabase-service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUPPORT_DEDUP_WINDOW_MS = 15 * 60_000;
const IDEMPOTENCY_BUCKET_MS = 2 * 60_000;
const MAX_TOTAL_ORDER_UNITS = 100;
const MAX_CATALOG_TERMS = 6;

function requireBusinessId(config?: RunnableConfig): string | null {
  const raw = config?.configurable?.business_id;
  return typeof raw === "string" && UUID_RE.test(raw) ? raw : null;
}

function isDryRun(config?: RunnableConfig): boolean {
  return config?.configurable?.dry_run === true;
}

function getConfigurablePhone(config?: RunnableConfig): string | null {
  const raw = config?.configurable?.customer_phone;
  if (typeof raw !== "string" || !raw.trim() || raw.trim() === "test-sender") {
    return null;
  }
  return normalizePhone(raw) ?? raw.trim();
}

export function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const AllocationSchema = z.object({
  product_id: z.string(),
  batch_id: z.string().nullable(),
  batch_number: z.string().nullish(),
  expiry_date: z.string().nullish(),
  quantity: z.number(),
});

interface NormalizedAllocation {
  product_id: string;
  batch_id: string | null;
  batch_number: string | null;
  expiry_date: string | null;
  quantity: number;
}

interface ResolvedItem {
  product_id: string;
  name: string;
  quantity: number;
  price: number;
  prescription_required: boolean;
}

function sanitizeStockError(rawMessage: string): string {
  const inDateMatch = rawMessage.match(
    /^Insufficient in-date stock for "([^"]+)": short by (\d+)/i,
  );
  if (inDateMatch) {
    return `Insufficient stock for "${inDateMatch[1]}" (short by ${inDateMatch[2]}).`;
  }

  const availMatch = rawMessage.match(
    /^Insufficient stock for "([^"]+)": requested (\d+), available (\d+)/i,
  );
  if (availMatch) {
    return `Insufficient stock for "${availMatch[1]}": requested ${availMatch[2]}, available ${availMatch[3]}.`;
  }

  const shortMatch = rawMessage.match(
    /^Insufficient stock for "([^"]+)": requested (\d+), short by (\d+)/i,
  );
  if (shortMatch) {
    return `Insufficient stock for "${shortMatch[1]}": requested ${shortMatch[2]}, short by ${shortMatch[3]}.`;
  }

  return "Requested items are not currently available in the requested quantity.";
}

function buildOrderIdempotencyKey(
  config: RunnableConfig | undefined,
  businessId: string,
  customerPhone: string,
  deliveryAddress: string,
  paymentMethod: string,
  items: ReadonlyArray<{ product_id: string; quantity: number }>,
): string {
  const explicit = config?.configurable?.idempotency_key;
  if (typeof explicit === "string" && explicit.trim().length > 0) {
    return explicit.trim();
  }
  const threadId =
    typeof config?.configurable?.thread_id === "string"
      ? config.configurable.thread_id
      : customerPhone;
  const canonicalItems = [...items]
    .sort((a, b) => a.product_id.localeCompare(b.product_id))
    .map((i) => `${i.product_id}:${i.quantity}`)
    .join(",");
  const bucket = Math.floor(Date.now() / IDEMPOTENCY_BUCKET_MS);
  const digest = createHash("sha256")
    .update(
      `${businessId}|${threadId}|${customerPhone}|${deliveryAddress.trim().toLowerCase()}|${paymentMethod}|${canonicalItems}|${bucket}`,
    )
    .digest("hex")
    .slice(0, 32);
  return `agent:${digest}`;
}

function formatOrderSuccessMessage(params: {
  orderNumber: number;
  totalAmount: number;
  needsPharmacistReview: boolean;
  rxItemNames: string[];
  paymentMethod: "cod" | "jazzcash";
  jazzcashNumber: string | null;
}): string {
  const jazzcashSuffix =
    params.paymentMethod === "jazzcash" && params.jazzcashNumber
      ? ` JazzCash payment number: ${params.jazzcashNumber}.`
      : "";

  if (params.needsPharmacistReview) {
    return `Order #${params.orderNumber} created successfully! Total: Rs. ${params.totalAmount}.${jazzcashSuffix} NOTE: this order contains prescription-only medicine (${params.rxItemNames.join(", ")}), so it is HELD for the pharmacist to review before a rider is assigned. Tell the customer their order is placed but needs pharmacist approval because it includes prescription medicine, and that the pharmacy will contact them to confirm the prescription. Do not promise a delivery time.`;
  }

  return `Order #${params.orderNumber} created successfully! Total: Rs. ${params.totalAmount}.${jazzcashSuffix} The order has been sent to the business dashboard.`;
}

// ─── Tool 1: Search Catalog ────────────────────────────────────────────────────

export const searchCatalogTool = tool(
  async ({ query }, config) => {
    const businessId = requireBusinessId(config);
    if (!businessId) {
      return "Error: Missing or invalid business context.";
    }

    const q = query.trim().slice(0, 120).toLowerCase();
    if (!q) {
      return "Error: Please provide a product name or keyword to search.";
    }

    try {
      const supabase = getServiceSupabase();
      const terms = q
        .split(/[^a-z0-9]+/i)
        .filter((t) => t.length > 1)
        .slice(0, MAX_CATALOG_TERMS);
      let dbQuery = supabase
        .from("products")
        .select(
          "name, price, in_stock_quantity, generic_name, strength, prescription_required",
        )
        .eq("business_id", businessId);

      dbQuery =
        terms.length > 0
          ? dbQuery.or(
              terms.map((t) => `search_text.ilike.%${escapeIlike(t)}%`).join(","),
            )
          : dbQuery.ilike("search_text", `%${escapeIlike(q)}%`);

      const { data, error } = await dbQuery.limit(6);

      if (error) {
        console.error("[search_catalog] Supabase error:", error.message);
        return "Error: Unable to search the catalog right now. Please try again shortly.";
      }

      if (!data || data.length === 0) {
        return `No items found matching "${query}". The business may not carry this product.`;
      }

      const results = data.map((p) => {
        const detail = [p.generic_name, p.strength].filter(Boolean).join(" ");
        const stock =
          p.in_stock_quantity > 0
            ? `${p.in_stock_quantity} in stock`
            : "OUT OF STOCK";
        const rx = p.prescription_required ? " [PRESCRIPTION REQUIRED]" : "";
        return `• ${p.name}${detail ? ` (${detail})` : ""} — Rs. ${p.price} (${stock})${rx}`;
      });

      return `Found items:\n${results.join("\n")}`;
    } catch (e: unknown) {
      console.error(
        "[search_catalog] Exception:",
        e instanceof Error ? e.message : String(e),
      );
      return "Error: Unable to search the catalog right now. Please try again shortly.";
    }
  },
  {
    name: "search_catalog",
    description:
      "Searches the product catalog for available items matching a query. Always use this before confirming any item — NEVER invent products or prices.",
    schema: z.object({
      query: z.string().trim().min(1).describe("The search term (item name or keyword)"),
    }),
  },
);

// ─── Tool 2: Create Draft Order ────────────────────────────────────────────────

export const createDraftOrderTool = tool(
  async (
    {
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
    },
    config,
  ) => {
    const businessId = requireBusinessId(config);
    if (!businessId) {
      return "Error: Missing or invalid business context. No order was created.";
    }

    const customerPhoneE164 = normalizePhone(customer_phone);
    if (!customerPhoneE164) {
      return "Error: A valid contact phone number is required before placing the order. Ask the customer for their phone number and try again. No order was created.";
    }

    // Bind customer identity to the verified WhatsApp sender when available so
    // an attacker cannot spoof another customer's phone or overwrite their record.
    const verifiedSenderPhone = getConfigurablePhone(config);
    const canonicalCustomerPhone = verifiedSenderPhone ?? customerPhoneE164;
    const dropoffContactPhone =
      verifiedSenderPhone && customerPhoneE164 !== verifiedSenderPhone
        ? customerPhoneE164
        : null;

    try {
      const supabase = getServiceSupabase();

      // Run fallback geocoding ONLY when validateExtraction has not already resolved delivery_source.
      let lat: number | null = delivery_lat ?? null;
      let lng: number | null = delivery_lng ?? null;
      let placeId: string | null = delivery_place_id ?? null;
      let precision: string | null = delivery_precision ?? null;
      let source: LocationSource =
        delivery_source ??
        (lat != null && lng != null ? "whatsapp_pin" : "text_only");

      if (delivery_source === undefined && (lat == null || lng == null)) {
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

      const { data: biz, error: bizError } = await supabase
        .from("businesses")
        .select(
          "jazzcash_number, address, address_lat, address_lng, address_place_id, address_precision",
        )
        .eq("id", businessId)
        .maybeSingle();

      if (bizError) {
        console.error("[create_draft_order] Business lookup error:", bizError.message);
        return "Error: Unable to load business details right now. No order was created.";
      }

      const resolvedPaymentMethod: "cod" | "jazzcash" =
        payment_method === "jazzcash" && biz?.jazzcash_number ? "jazzcash" : "cod";

      const pickupAddress = biz?.address ?? "Not Provided";
      const pickupLat = biz?.address_lat ?? null;
      const pickupLng = biz?.address_lng ?? null;
      const pickupSource: LocationSource =
        pickupLat != null && pickupLng != null ? "geocoded" : "text_only";

      // Resolve every line item against the catalog (DB price is authoritative).
      const resolvedItems: ResolvedItem[] = [];
      const unresolved: string[] = [];

      for (const it of items) {
        const itemName = it.name.trim();
        const escapedName = escapeIlike(itemName);

        let { data: prod } = await supabase
          .from("products")
          .select("id, name, price, prescription_required")
          .eq("business_id", businessId)
          .ilike("name", escapedName)
          .limit(1)
          .maybeSingle();

        if (!prod) {
          ({ data: prod } = await supabase
            .from("products")
            .select("id, name, price, prescription_required")
            .eq("business_id", businessId)
            .ilike("name", `%${escapedName}%`)
            .limit(1)
            .maybeSingle());
        }

        if (!prod) {
          const terms = itemName
            .toLowerCase()
            .split(/[^a-z0-9]+/i)
            .filter((t) => t.length > 1);
          if (terms.length > 0) {
            let aliasQuery = supabase
              .from("products")
              .select("id, name, price, prescription_required")
              .eq("business_id", businessId);
            for (const t of terms) {
              aliasQuery = aliasQuery.ilike("search_text", `%${escapeIlike(t)}%`);
            }
            ({ data: prod } = await aliasQuery.limit(1).maybeSingle());
          }
        }

        if (!prod) {
          unresolved.push(itemName);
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
          ", ",
        )}. Use search_catalog to confirm the exact product names with the customer, then try again. No order was created.`;
      }

      // Merge duplicate resolved product_ids before pricing, stock reservation, and order insert.
      const mergedByProduct = new Map<string, ResolvedItem>();
      for (const item of resolvedItems) {
        const existing = mergedByProduct.get(item.product_id);
        if (existing) {
          existing.quantity += item.quantity;
        } else {
          mergedByProduct.set(item.product_id, { ...item });
        }
      }
      const mergedItems = Array.from(mergedByProduct.values());

      const totalUnits = mergedItems.reduce((sum, item) => sum + item.quantity, 0);
      if (totalUnits > MAX_TOTAL_ORDER_UNITS) {
        return `Error: A single WhatsApp order cannot exceed ${MAX_TOTAL_ORDER_UNITS} total units. Ask the customer to reduce quantities or contact support for bulk orders. No order was created.`;
      }

      const totalAmount = mergedItems.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0,
      );
      const rxItems = mergedItems.filter((i) => i.prescription_required);
      const needsPharmacistReview = rxItems.length > 0;

      if (isDryRun(config)) {
        const jazzcashNote =
          resolvedPaymentMethod === "jazzcash" && biz?.jazzcash_number
            ? ` JazzCash payment number: ${biz.jazzcash_number}.`
            : "";
        const rxNote = needsPharmacistReview
          ? ` Prescription review required for: ${rxItems.map((i) => i.name).join(", ")}.`
          : "";
        return `[DRY RUN] Order #0 created successfully (simulated — not saved to database). Total: Rs. ${totalAmount}.${jazzcashNote}${rxNote}`;
      }

      const orderThrottleKey = `${businessId}:${canonicalCustomerPhone}`;
      if (await isThrottledShared("agent-order", orderThrottleKey)) {
        return "Error: Too many recent orders from this number. Please wait a few minutes or contact support for additional orders. No order was created.";
      }

      // Upsert customer atomically on (business_id, phone_number).
      const { data: customer, error: custError } = await supabase
        .from("customers")
        .upsert(
          {
            business_id: businessId,
            name: customer_name,
            phone_number: canonicalCustomerPhone,
          },
          { onConflict: "business_id,phone_number" },
        )
        .select("id")
        .single();

      if (custError || !customer) {
        console.error("[create_draft_order] Customer upsert error:", custError?.message);
        return "Error: Unable to record customer details right now. No order was created.";
      }

      // Reserve stock atomically before creating the order.
      const stockItems: Json = mergedItems.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
      }));

      const { data: allocation, error: stockError } = await supabase.rpc(
        "reserve_stock",
        {
          p_business_id: businessId,
          p_items: stockItems,
        },
      );

      if (stockError) {
        console.warn("[create_draft_order] reserve_stock rejected:", stockError.message);
        const safeMessage = sanitizeStockError(stockError.message);
        return `Could not place the order: ${safeMessage} Tell the customer what is available and offer to adjust the quantity. No order was created.`;
      }

      const parsedAlloc = z.array(AllocationSchema).safeParse(allocation);
      const alloc: NormalizedAllocation[] = parsedAlloc.success
        ? parsedAlloc.data.map((a) => ({
            product_id: a.product_id,
            batch_id: a.batch_id,
            batch_number: a.batch_number ?? null,
            expiry_date: a.expiry_date ?? null,
            quantity: a.quantity,
          }))
        : [];

      const batchesByProduct = new Map<string, NormalizedAllocation[]>();
      for (const a of alloc) {
        if (!a.batch_id) continue;
        const list = batchesByProduct.get(a.product_id) ?? [];
        list.push(a);
        batchesByProduct.set(a.product_id, list);
      }

      const idempotencyKey = buildOrderIdempotencyKey(
        config,
        businessId,
        canonicalCustomerPhone,
        delivery_address,
        resolvedPaymentMethod,
        mergedItems,
      );

      const orderItemsJson: Json = mergedItems.map((i) => ({
        product_id: i.product_id,
        name: i.name,
        quantity: i.quantity,
        price: i.price,
        prescription_required: i.prescription_required,
        batches: (batchesByProduct.get(i.product_id) ?? []).map((b) => ({
          product_id: b.product_id,
          batch_id: b.batch_id,
          batch_number: b.batch_number,
          expiry_date: b.expiry_date,
          quantity: b.quantity,
        })),
      }));

      const { data: order, error: orderError } = await supabase
        .from("orders")
        .insert({
          business_id: businessId,
          customer_id: customer.id,
          customer_name,
          customer_phone: canonicalCustomerPhone,
          dropoff_contact_phone: dropoffContactPhone,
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
          idempotency_key: idempotencyKey,
          items: orderItemsJson,
        })
        .select("id, order_number")
        .single();

      if (orderError) {
        const allocJson: Json = alloc.map((a) => ({
          product_id: a.product_id,
          batch_id: a.batch_id,
          batch_number: a.batch_number,
          expiry_date: a.expiry_date,
          quantity: a.quantity,
        }));
        const { error: restoreError } = await supabase.rpc("restore_stock", {
          p_business_id: businessId,
          p_allocation: allocJson,
        });
        if (restoreError) {
          console.error(
            "[create_draft_order] stock restore failed after order insert error:",
            restoreError.message,
          );
        }

        // Duplicate idempotency key: return the already-created order idempotently.
        if (orderError.code === "23505") {
          const { data: existingOrder } = await supabase
            .from("orders")
            .select("id, order_number, total_amount")
            .eq("business_id", businessId)
            .eq("idempotency_key", idempotencyKey)
            .maybeSingle();

          if (existingOrder) {
            return formatOrderSuccessMessage({
              orderNumber: existingOrder.order_number,
              totalAmount: Number(existingOrder.total_amount),
              needsPharmacistReview,
              rxItemNames: rxItems.map((i) => i.name),
              paymentMethod: resolvedPaymentMethod,
              jazzcashNumber: biz?.jazzcash_number ?? null,
            });
          }
        }

        console.error("[create_draft_order] Order insert error:", orderError.message);
        return "Error: Unable to create the order right now. Please try again or contact support.";
      }

      await recordAttemptShared("agent-order", orderThrottleKey);

      if (!needsPharmacistReview) {
        const { error: cascadeError } = await supabase.rpc("offer_next_driver", {
          p_order_id: order.id,
        });
        if (cascadeError) {
          console.error(
            "[create_draft_order] Error initiating offer_next_driver cascade:",
            cascadeError.message,
          );
        }
      }

      return formatOrderSuccessMessage({
        orderNumber: order.order_number,
        totalAmount,
        needsPharmacistReview,
        rxItemNames: rxItems.map((i) => i.name),
        paymentMethod: resolvedPaymentMethod,
        jazzcashNumber: biz?.jazzcash_number ?? null,
      });
    } catch (e: unknown) {
      console.error(
        "[create_draft_order] Exception:",
        e instanceof Error ? e.message : String(e),
      );
      return "Error: Unable to create the order right now. Please try again or contact support.";
    }
  },
  {
    name: "create_draft_order",
    description:
      "Creates the order in the system. ONLY call this AFTER the customer has explicitly confirmed all details (items, whole-number quantities, prices, address, name, phone). Never call this speculatively.",
    schema: z.object({
      customer_name: z.string().trim().min(1).max(120).describe("The customer's name"),
      customer_phone: z
        .string()
        .trim()
        .min(1)
        .max(32)
        .describe(
          "The contact phone number the customer gave you for this delivery. Ask for it together with their name — never invent it or pass a placeholder.",
        ),
      delivery_address: z
        .string()
        .trim()
        .min(1)
        .max(400)
        .describe("The delivery address provided by the customer"),
      payment_method: z
        .enum(["cod", "jazzcash"])
        .optional()
        .describe(
          "How the customer chose to pay. Only pass 'jazzcash' if the business accepts JazzCash AND the customer picked it; otherwise omit or pass 'cod'.",
        ),
      items: z
        .array(
          z.object({
            name: z.string().trim().min(1),
            quantity: z.number().int().min(1).max(100),
            price: z.number().nonnegative().optional(),
          }),
        )
        .min(1)
        .max(50)
        .describe(
          "The confirmed items with exact catalog name and whole-number quantity. Do not include price — the catalog price is always used.",
        ),
      delivery_lat: z.number().optional().describe("System-injected latitude. Do not set."),
      delivery_lng: z.number().optional().describe("System-injected longitude. Do not set."),
      delivery_source: z
        .enum(["whatsapp_pin", "geocoded", "manual_pin", "text_only"])
        .optional()
        .describe("System-injected location source. Do not set."),
      delivery_place_id: z
        .string()
        .optional()
        .describe("System-injected place id. Do not set."),
      delivery_precision: z
        .string()
        .optional()
        .describe("System-injected geocode precision. Do not set."),
    }),
  },
);

// ─── Tool 3: Escalate to Support ───────────────────────────────────────────────

export const escalateToSupportTool = tool(
  async ({ reason, callback_number }, config) => {
    const businessId = requireBusinessId(config);
    if (!businessId) {
      return "Error: Missing or invalid business context. No support request was created.";
    }

    const callback = normalizePhone(callback_number);
    if (!callback) {
      return (
        "Error: a valid callback number is required before escalating. " +
        "Ask the customer which number support should call them back on " +
        "(they may say to use the one they are messaging from), then call " +
        "this tool again with that number. No support request was created."
      );
    }

    if (isDryRun(config)) {
      return `[DRY RUN] Support escalation validated for callback ${callback} (simulated — not saved to database).`;
    }

    try {
      const supabase = getServiceSupabase();
      const customerPhone = getConfigurablePhone(config);
      const dedupCutoff = new Date(Date.now() - SUPPORT_DEDUP_WINDOW_MS).toISOString();

      // Deduplicate open requests from the same customer within 15 minutes.
      let dedupQuery = supabase
        .from("support_requests")
        .select("id")
        .eq("business_id", businessId)
        .eq("status", "open")
        .gte("created_at", dedupCutoff);

      dedupQuery = customerPhone
        ? dedupQuery.eq("customer_phone", customerPhone)
        : dedupQuery.eq("callback_phone", callback);

      const { data: existingRequest } = await dedupQuery.limit(1).maybeSingle();

      if (!existingRequest) {
        const { error: insertError } = await supabase
          .from("support_requests")
          .insert({
            business_id: businessId,
            customer_phone: customerPhone,
            callback_phone: callback,
            reason,
            status: "open",
          });

        if (insertError) {
          console.error("[escalate_to_support] Insert error:", insertError.message);
          return "Error: Unable to submit the support request right now. Please ask the customer to call support directly.";
        }
      }

      // Best-effort: flag ONLY a pending order (never overwrite assigned/picked_up/in_transit).
      if (customerPhone) {
        try {
          const { data: pendingOrder } = await supabase
            .from("orders")
            .select("id")
            .eq("business_id", businessId)
            .eq("customer_phone", customerPhone)
            .eq("status", "pending")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (pendingOrder) {
            await supabase
              .from("orders")
              .update({ status: "needs_attention" })
              .eq("id", pendingOrder.id)
              .eq("status", "pending");
          }
        } catch (e) {
          console.error("[escalate_to_support] order flagging failed:", e);
        }
      }

      return existingRequest
        ? `Support has already been notified — a team member will call ${callback}.`
        : `Support has been notified — a team member will call ${callback}.`;
    } catch (e: unknown) {
      console.error(
        "[escalate_to_support] Exception:",
        e instanceof Error ? e.message : String(e),
      );
      return "Error: Unable to submit the support request right now. Please ask the customer to call support directly.";
    }
  },
  {
    name: "escalate_to_support",
    description:
      "Notify the business owner that this customer needs a human — call this when the customer is confused, stuck, frustrated, explicitly asks for a person, OR right after an order is completed if they want a callback. REQUIRES a callback number: ask the customer for it first.",
    schema: z.object({
      reason: z
        .string()
        .trim()
        .min(1)
        .max(500)
        .describe(
          'A short summary of why the customer needs a human (e.g. "customer confused about how to order", "order complete, wants confirmation call").',
        ),
      callback_number: z
        .string()
        .trim()
        .min(1)
        .describe(
          "REQUIRED. The phone number the customer asked support to call them back on. Ask them for it before calling this tool; if they say to use the number they are messaging from, pass that. Must be a real phone number.",
        ),
    }),
  },
);

// ─── Tool 4: Search Business Knowledge ─────────────────────────────────────────

export const searchBusinessKnowledgeTool = tool(
  async ({ query }, config) => {
    const businessId = requireBusinessId(config);
    if (!businessId) {
      return "Error: Missing or invalid business context.";
    }

    try {
      const chunks = await retrieveKnowledge(businessId, query, { topK: 4 });
      if (chunks.length === 0) {
        return "No business knowledge found for that question. Do NOT invent an answer — offer to check with the team.";
      }
      const body = chunks
        .map((c) => {
          const safeTitle = c.title?.replace(/<\/?business_knowledge>/gi, "").trim();
          const safeContent = c.content.replace(/<\/?business_knowledge>/gi, "").trim();
          return safeTitle ? `**${safeTitle}**\n${safeContent}` : safeContent;
        })
        .join("\n\n")
        .slice(0, 4_000);
      return `<business_knowledge>\n${body}\n</business_knowledge>`;
    } catch (e: unknown) {
      console.error(
        "[search_business_knowledge] Exception:",
        e instanceof Error ? e.message : String(e),
      );
      return "Error: Unable to search business policies right now. Offer to check with the team.";
    }
  },
  {
    name: "search_business_knowledge",
    description:
      "Search the business's own knowledge base — FAQs, policies, working hours, delivery rules, refund/return rules, promotions, owner instructions — to answer a customer question about how the business operates. Answer ONLY from what it returns; never invent policies.",
    schema: z.object({
      query: z.string().trim().min(1).describe("The customer's question, in English"),
    }),
  },
);

export const agentTools = [
  searchCatalogTool,
  createDraftOrderTool,
  escalateToSupportTool,
  searchBusinessKnowledgeTool,
];
