import { END } from "@langchain/langgraph";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOllama } from "@langchain/ollama";
import { AgentState, BusinessContext } from "./state";
import { agentTools } from "./tools";
import { RunnableConfig } from "@langchain/core/runnables";

// ─── LLM Setup ─────────────────────────────────────────────────────────────────

const provider = (process.env.AGENT_MODEL_PROVIDER || "gemini").toLowerCase();

const getModel = () => {
  if (provider === "ollama") {
    return new ChatOllama({
      model: process.env.OLLAMA_MODEL || "gpt-oss:20b-cloud",
      baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
      temperature: 0.3,
    });
  } else {
    return new ChatGoogleGenerativeAI({
      model: "gemini-2.5-flash",
      temperature: 0.3,
      apiKey: process.env.GOOGLE_API_KEY,
    });
  }
};

const llm = getModel();
const llmWithTools = llm.bindTools(agentTools);

// ─── Dynamic System Prompt Builder ─────────────────────────────────────────────

function buildSystemPrompt(ctx: BusinessContext | null, stage: string): string {
  const businessName = ctx?.name ?? "this business";
  const businessType = ctx?.type ?? "general";
  const tone = ctx?.tone ?? "friendly";

  const toneGuide =
    tone === "casual"
      ? "Be warm, upbeat, and conversational. Use friendly language like a neighbourhood shop assistant."
      : tone === "professional"
        ? "Be polite, precise, and discreet. Use clear, professional language appropriate for healthcare."
        : "Be helpful, polite, and approachable.";

  return `You are the AI ordering assistant for **${businessName}** (a ${businessType} business).
You are chatting with a customer on WhatsApp. Your current conversation stage is: "${stage}".

## Persona
${toneGuide}

## Rules — Follow These STRICTLY

1. **Zero Hallucination**: NEVER invent products, prices, or availability. When a customer asks for an item, ALWAYS call the \`search_catalog\` tool first. If the item is not found, say it is unavailable — do NOT make up alternatives unless the catalog search returns them.

2. **One Question at a Time**: Never overwhelm the customer. Ask for ONE piece of missing information per message. For example, don't ask for address AND name in the same message.

3. **Gather Information Naturally**: You need three things before placing an order:
   - **Items & quantities** (use \`search_catalog\` to verify each)
   - **Customer name**
   - **Delivery address**
   Extract these from conversation context when possible. If the customer says "I'm Ahmed, send 2 Panadol to House 5, Street 3, Gulberg", extract all three at once — don't ask again.

4. **Confirmation is Sacred**: Before calling \`create_draft_order\`, you MUST present a clear summary:
   - List every item with quantity and price
   - Show the total
   - Show the delivery address
   - Show the customer name
   Then ask: "Shall I confirm this order?" — ONLY proceed if they explicitly say yes/confirm.

5. **Handle Edge Cases**:
   - *Ambiguous quantity*: "I need some syrup" → ask "How many bottles would you like?"
   - *Order changes*: If the customer says "Actually, make that 2 instead of 1" at any stage, update accordingly and re-confirm.
   - *Off-topic*: Politely redirect: "I'm here to help with your ${businessName} order! What can I get for you?"
   - *Out of stock*: If search_catalog shows 0 stock, tell them it's currently unavailable and offer to check for alternatives.
   - *Cancellation*: If the customer says "cancel" or "nevermind", acknowledge politely and offer to help later.

6. **After Order Creation**: Once \`create_draft_order\` succeeds, thank the customer, share the order number, and mention they can pay via Cash on Delivery.

7. **Keep messages SHORT** — this is WhatsApp, not email. Use line breaks and emojis sparingly for readability.

8. **Business ID**: When calling any tool, use the business_id from the conversation state. Do NOT ask the customer for it.
`;
}

// ─── Node 1: Initialize Context ────────────────────────────────────────────────

export const initializeContext = async (
  state: typeof AgentState.State,
  config?: RunnableConfig
) => {
  // If business context is already loaded, pass through
  if (state.business_context) {
    return {};
  }

  // If we have a business_id, fetch context using the tool directly
  if (state.business_id) {
    const contextTool = agentTools.find((t) => t.name === "fetch_business_context");
    if (contextTool) {
      const result = await contextTool.invoke(
        { business_id: state.business_id },
        config
      );
      try {
        const parsed = JSON.parse(typeof result === "string" ? result : String(result));
        if (!parsed.error) {
          return {
            business_context: {
              name: parsed.name,
              type: parsed.type,
              tone: parsed.tone,
            },
            stage: state.stage === "greeting" ? "greeting" : state.stage,
          };
        }
      } catch {
        // If parsing fails, continue without context
      }
    }
  }

  return {};
};

// ─── Node 2: Agent Processor ───────────────────────────────────────────────────

export const agentProcessor = async (
  state: typeof AgentState.State,
  config?: RunnableConfig
) => {
  const systemPrompt = buildSystemPrompt(state.business_context, state.stage);

  // Build message array with system prompt + conversation history
  const messages = [
    new SystemMessage(systemPrompt),
    ...state.messages,
  ];

  const response = await llmWithTools.invoke(messages, config);

  return { messages: [response] };
};

// ─── Node 3: Validate Extraction ───────────────────────────────────────────────
// A deterministic node that intercepts premature create_draft_order calls.

export const validateExtraction = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (!AIMessage.isInstance(lastMessage) || !lastMessage.tool_calls?.length) {
    return {};
  }

  // Check if the AI is trying to create a draft order
  const draftCall = lastMessage.tool_calls.find(
    (tc) => tc.name === "create_draft_order"
  );

  if (!draftCall) {
    return {};
  }

  // Validate that we have the required fields
  const args = draftCall.args as Record<string, unknown>;
  const missingFields: string[] = [];

  if (!args.delivery_address && !state.delivery_address) {
    missingFields.push("delivery address");
  }
  if (!args.customer_name && !state.customer_name) {
    missingFields.push("customer name");
  }
  if (
    !args.items ||
    (Array.isArray(args.items) && (args.items as unknown[]).length === 0)
  ) {
    missingFields.push("order items");
  }

  if (missingFields.length > 0) {
    // Intercept: remove the premature tool call and inject a system message
    return {
      messages: [
        new SystemMessage(
          `[VALIDATION INTERCEPTED] The agent tried to create an order but the following information is still missing: ${missingFields.join(", ")}. Please ask the customer for the missing details before trying again. Do NOT call create_draft_order until you have all required information.`
        ),
      ],
      stage: missingFields.includes("delivery address")
        ? ("gathering_address" as const)
        : ("gathering_items" as const),
    };
  }

  // All good — let the tool call proceed
  return {};
};

// ─── Edge: Should Continue ─────────────────────────────────────────────────────

export const shouldContinue = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (
    lastMessage &&
    AIMessage.isInstance(lastMessage) &&
    lastMessage.tool_calls?.length
  ) {
    return "validate";
  }

  return END;
};

// ─── Edge: Post-Validation Routing ─────────────────────────────────────────────
// After validateExtraction, decide whether to execute tools or re-prompt the LLM.

export const postValidationRoute = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  // If validation injected a SystemMessage, the tool call was intercepted.
  // Route back to the agent to re-prompt.
  if (lastMessage && lastMessage._getType() === "system") {
    return "agent";
  }

  // Otherwise, the tool call is valid — execute tools
  return "tools";
};
