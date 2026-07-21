import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { formatToWhatsApp } from "./whatsapp-formatter";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import { RunnableConfig } from "@langchain/core/runnables";
import { buildSystemPrompt } from "./prompts";
import { llmWithTools, provider } from "./llm";

// ─── Node 1: Initialize Context ────────────────────────────────────────────────

export const initializeContext = async (
  state: typeof AgentState.State,
  config?: RunnableConfig
) => {
  // Pass through only if the cached context belongs to the business this turn
  // is for. A stale context would make the agent greet as the wrong business
  // while orders are written against state.business_id.
  if (state.business_context && state.context_business_id === state.business_id) {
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
              jazzcash_available: Boolean(parsed.jazzcash_available),
            },
            context_business_id: state.business_id,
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
  const systemPrompt = buildSystemPrompt(state.business_context, state.stage, state.business_id);

  // Build message array with system prompt + conversation history
  const messages = [
    new SystemMessage(systemPrompt),
    ...state.messages,
  ];

  console.log(`[agentProcessor] Invoking LLM (${provider}) with ${messages.length} messages`);
  const response = await llmWithTools.invoke(messages, config);

  if (response.tool_calls && response.tool_calls.length > 0) {
    console.log("[agentProcessor] LLM Tool Calls:", JSON.stringify(response.tool_calls, null, 2));
  } else {
    console.log("[agentProcessor] LLM Content (No Tool Calls):", response.content);
  }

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
  // A real contact number is required — "test-sender" is the placeholder the
  // agent-test tab seeds state with, and must not reach a created order.
  const phone = (args.customer_phone as string | undefined) ?? state.customer_phone;
  if (!phone || phone.trim() === "" || phone === "test-sender") {
    missingFields.push("contact phone number");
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

// ─── Node 4: Format WhatsApp Response ──────────────────────────────────────────
// A deterministic post-processing node that translates Markdown to WhatsApp formatting.

export const formatResponse = (state: typeof AgentState.State) => {
  const lastMessage = state.messages[state.messages.length - 1];

  if (
    lastMessage &&
    AIMessage.isInstance(lastMessage) &&
    typeof lastMessage.content === "string"
  ) {
    const formattedContent = formatToWhatsApp(lastMessage.content);
    if (formattedContent !== lastMessage.content) {
      const formattedMessage = new AIMessage({
        content: formattedContent,
        id: lastMessage.id,
        tool_calls: lastMessage.tool_calls,
      });

      return {
        messages: [...state.messages.slice(0, -1), formattedMessage],
      };
    }
  }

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

  return "formatResponse";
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
