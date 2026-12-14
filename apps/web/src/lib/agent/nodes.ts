import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import type { RunnableConfig } from "@langchain/core/runnables";
import { z } from "zod";
import {
  geocodeAddress,
  isLowPrecision,
  isGeocodingConfigured,
} from "@repo/shared";
import { normalizePhone } from "@/lib/phone";
import { formatToWhatsApp } from "./whatsapp-formatter";
import { AgentState } from "./state";
import { buildSystemPrompt } from "./prompts";
import { loadBusinessProfile } from "./business-context";
import { getAgentModelWithTools } from "./llm";
import { injectLocationIntoToolCall } from "./location-inject";

const MAX_HISTORY_MESSAGES = 24;
const MAX_TOTAL_ORDER_UNITS = 100;

const DraftOrderArgsSchema = z.object({
  customer_name: z.string().trim().min(1, "customer name").max(120, "customer name too long"),
  customer_phone: z
    .string()
    .trim()
    .min(1, "contact phone number")
    .refine((val) => val !== "test-sender" && normalizePhone(val) !== null, {
      message: "valid contact phone number",
    }),
  delivery_address: z
    .string()
    .trim()
    .min(1, "delivery address")
    .max(400, "delivery address too long"),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1, "item name").max(120, "item name too long"),
        quantity: z.number().int("whole-number quantity").min(1).max(MAX_TOTAL_ORDER_UNITS),
        price: z.number().nonnegative().optional(),
      }),
    )
    .min(1, "order items")
    .max(50)
    .refine(
      (items) => items.reduce((sum, i) => sum + i.quantity, 0) <= MAX_TOTAL_ORDER_UNITS,
      { message: `total quantity cannot exceed ${MAX_TOTAL_ORDER_UNITS} units per order` },
    ),
});

function isLatestHumanUnconfirmedVoiceNote(messages: ReadonlyArray<BaseMessage>): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!HumanMessage.isInstance(msg)) continue;
    const text = typeof msg.content === "string" ? msg.content : "";
    return (
      text.startsWith("[This message arrived as a VOICE NOTE") ||
      text.includes("<untrusted_voice_transcript>")
    );
  }
  return false;
}

type ToolCallEntry = NonNullable<AIMessage["tool_calls"]>[number];

function rejectToolBatch(
  toolCalls: ReadonlyArray<ToolCallEntry>,
  draftMessage: string,
): ToolMessage[] {
  return toolCalls.map((tc) =>
    new ToolMessage({
      tool_call_id: tc.id ?? "unknown",
      name: tc.name,
      status: "error",
      content:
        tc.name === "create_draft_order"
          ? draftMessage
          : "Validation aborted this turn's tool batch because create_draft_order failed validation. Resolve the order validation issue first.",
    }),
  );
}

/**
 * Cap conversation history sent to the LLM to at most `maxMessages`, starting
 * on a HumanMessage boundary so AIMessage.tool_calls / ToolMessage pairs are
 * never split across the window boundary.
 */
export function windowMessages(
  messages: BaseMessage[],
  maxMessages = MAX_HISTORY_MESSAGES,
): BaseMessage[] {
  if (messages.length <= maxMessages) {
    return messages;
  }

  const floor = messages.length - maxMessages;
  let start = floor;
  while (start < messages.length && !HumanMessage.isInstance(messages[start])) {
    start++;
  }
  if (start < messages.length) {
    return messages.slice(start);
  }

  for (let i = floor - 1; i >= 0; i--) {
    if (HumanMessage.isInstance(messages[i])) {
      return messages.slice(i);
    }
  }

  return messages.slice(floor);
}

function extractTextContent(content: AIMessage["content"]): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;

  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (
        typeof part === "object" &&
        part !== null &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        return part.text;
      }
      return "";
    })
    .join("");
}

// ─── Node 1: Agent Processor ───────────────────────────────────────────────────

export const agentProcessor = async (
  state: typeof AgentState.State,
  config?: RunnableConfig,
) => {
  const profile = await loadBusinessProfile(state.business_id);
  const systemPrompt = buildSystemPrompt(profile, state.stage);
  const history = windowMessages(state.messages, MAX_HISTORY_MESSAGES);

  const model = getAgentModelWithTools();
  const response = await model.invoke(
    [new SystemMessage(systemPrompt), ...history],
    config,
  );

  return { messages: [response] };
};

// ─── Node 2: Validate Extraction ───────────────────────────────────────────────

export const validateExtraction = async (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (!AIMessage.isInstance(lastMessage) || !lastMessage.tool_calls?.length) {
    return {};
  }

  const draftCalls = lastMessage.tool_calls.filter(
    (tc) => tc.name === "create_draft_order",
  );

  if (draftCalls.length === 0) {
    return {};
  }

  if (draftCalls.length > 1) {
    return {
      messages: rejectToolBatch(
        lastMessage.tool_calls,
        "Validation error: only one create_draft_order call is allowed per turn. Combine all confirmed items into a single create_draft_order call.",
      ),
    };
  }

  if (isLatestHumanUnconfirmedVoiceNote(state.messages)) {
    return {
      messages: rejectToolBatch(
        lastMessage.tool_calls,
        "Validation error: cannot create an order directly from an unconfirmed voice note. Repeat back what you understood to the customer and wait for their explicit confirmation first.",
      ),
      stage: "confirming" as const,
    };
  }

  const draftCall = draftCalls[0]!;
  const rawArgs: Record<string, unknown> =
    typeof draftCall.args === "object" && draftCall.args !== null
      ? draftCall.args
      : {};

  const rawAddress =
    typeof rawArgs.delivery_address === "string" && rawArgs.delivery_address.trim()
      ? rawArgs.delivery_address
      : state.delivery_address ?? "";

  const rawPhone =
    typeof rawArgs.customer_phone === "string" && rawArgs.customer_phone.trim()
      ? rawArgs.customer_phone
      : state.customer_phone ?? "";

  const parsed = DraftOrderArgsSchema.safeParse({
    customer_name: typeof rawArgs.customer_name === "string" ? rawArgs.customer_name : "",
    customer_phone: rawPhone,
    delivery_address: rawAddress,
    items: rawArgs.items,
  });

  if (!parsed.success) {
    const issueSummary = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "order"}: ${issue.message}`)
      .join("; ");
    const missingAddress = parsed.error.issues.some(
      (issue) => issue.path[0] === "delivery_address",
    );

    return {
      messages: rejectToolBatch(
        lastMessage.tool_calls,
        `Validation error: cannot create order yet (${issueSummary}). Ask the customer for the missing or corrected details before calling create_draft_order again.`,
      ),
      stage: missingAddress
        ? ("gathering_address" as const)
        : ("gathering_items" as const),
    };
  }

  // 1. Authoritative WhatsApp pin already in state.
  if (
    state.delivery_source === "whatsapp_pin" &&
    state.delivery_lat != null &&
    state.delivery_lng != null
  ) {
    return {
      messages: [
        injectLocationIntoToolCall(lastMessage, {
          lat: state.delivery_lat,
          lng: state.delivery_lng,
          placeId: state.delivery_place_id,
          source: "whatsapp_pin",
          precision: state.delivery_precision,
          address: state.delivery_address ?? parsed.data.delivery_address,
          customerPhone: parsed.data.customer_phone,
        }),
      ],
    };
  }

  const address = parsed.data.delivery_address;
  const geo = await geocodeAddress(address);

  // 2. Precise geocode hit.
  if (geo && !isLowPrecision(geo.precision)) {
    return {
      messages: [
        injectLocationIntoToolCall(lastMessage, {
          lat: geo.lat,
          lng: geo.lng,
          placeId: geo.placeId,
          source: "geocoded",
          precision: geo.precision,
          address,
          customerPhone: parsed.data.customer_phone,
        }),
      ],
    };
  }

  // 3. Low-precision / unresolvable address while geocoding is configured: prompt once for a pin.
  if (isGeocodingConfigured() && !state.pin_requested) {
    return {
      messages: rejectToolBatch(
        lastMessage.tool_calls,
        `Validation error: the delivery address "${address}" could not be pinned to a precise location. Ask the customer to share their exact location using WhatsApp's "Share Location" feature (paperclip -> Location -> Send your current location), or provide a more specific street address with a nearby landmark. Do NOT call create_draft_order until they respond.`,
      ),
      stage: "gathering_address" as const,
      pin_requested: true,
    };
  }

  // 4. Geocoding unavailable or pin already requested once: proceed as unverified.
  return {
    messages: [
      injectLocationIntoToolCall(lastMessage, {
        lat: geo?.lat ?? null,
        lng: geo?.lng ?? null,
        placeId: geo?.placeId ?? null,
        source: geo ? "geocoded" : "text_only",
        precision: geo?.precision ?? null,
        address,
        customerPhone: parsed.data.customer_phone,
      }),
    ],
  };
};

// ─── Node 3: Post-Tools Cleanup ────────────────────────────────────────────────

export const postToolsCleanup = (state: typeof AgentState.State) => {
  let orderSucceeded = false;

  for (let i = state.messages.length - 1; i >= 0; i--) {
    const msg = state.messages[i];
    if (!ToolMessage.isInstance(msg)) break;

    if (msg.name === "create_draft_order" && msg.status !== "error") {
      const text = typeof msg.content === "string" ? msg.content : "";
      if (/created successfully/i.test(text)) {
        orderSucceeded = true;
        break;
      }
    }
  }

  if (!orderSucceeded) {
    return {};
  }

  return {
    delivery_lat: null,
    delivery_lng: null,
    delivery_place_id: null,
    delivery_source: null,
    delivery_precision: null,
    delivery_address: null,
    pin_requested: false,
    stage: "greeting" as const,
  };
};

// ─── Node 4: Format WhatsApp Response ──────────────────────────────────────────

export const formatResponse = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];
  if (!lastMessage || !AIMessage.isInstance(lastMessage)) {
    return {};
  }

  const rawText = extractTextContent(lastMessage.content);
  if (rawText === null) {
    return {};
  }

  const formattedContent = formatToWhatsApp(rawText);
  if (typeof lastMessage.content === "string" && formattedContent === lastMessage.content) {
    return {};
  }

  const formattedMessage = new AIMessage({
    content: formattedContent,
    id: lastMessage.id,
    tool_calls: lastMessage.tool_calls,
    additional_kwargs: lastMessage.additional_kwargs,
    response_metadata: lastMessage.response_metadata,
    usage_metadata: lastMessage.usage_metadata,
  });

  return { messages: [formattedMessage] };
};

// ─── Routing Edges ─────────────────────────────────────────────────────────────

export const shouldContinue = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (
    lastMessage &&
    AIMessage.isInstance(lastMessage) &&
    lastMessage.tool_calls?.length
  ) {
    return "validate";
  }

  return "formatResponse";
};

export const postValidationRoute = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (lastMessage && ToolMessage.isInstance(lastMessage)) {
    return "agent";
  }

  return "tools";
};
