import { END } from "@langchain/langgraph";
import { AIMessage } from "@langchain/core/messages";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import { RunnableConfig } from "@langchain/core/runnables";

// Initialize the LLM
const llm = new ChatGoogleGenerativeAI({
  model: "gemini-2.5-flash",
  temperature: 0,
});

// Bind tools to the LLM
const llmWithTools = llm.bindTools(agentTools);

const SYSTEM_PROMPT = `You are a helpful, frictionless AI receptionist taking orders for a business via WhatsApp.
Your goal is to collect the user's order, check inventory, and finalize the order.

Follow these rules:
1. Always be polite and concise (this is WhatsApp).
2. Ask for the customer's name if you don't know it.
3. Ask for their delivery address if you don't have it.
4. When they ask for an item, ALWAYS use the 'check_inventory' tool to verify it's in stock before confirming.
5. If an item is out of stock, apologize and suggest something similar if possible.
6. Once you have their Name, Address, and confirmed Items, use the 'finalize_order' tool.
7. After finalizing, tell the customer their order is confirmed and mention they can pay with Cash on Delivery (COD) or provide a digital wallet link if applicable.
`;

// Node function to call the LLM
export const callModel = async (state: typeof AgentState.State, config?: RunnableConfig) => {
  // Prepend system prompt dynamically if not using messageModifier
  // In LangGraph native, a system prompt is typically just a SystemMessage at the start,
  // or injected natively in the bound LLM. For simplicity, we can pass it as a system message.
  
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...state.messages,
  ];

  const response = await llmWithTools.invoke(messages, config);

  // Return the new message to be appended to the state
  return { messages: [response] };
};

// Edge function to determine next routing step
export const shouldContinue = (state: typeof AgentState.State) => {
  const messages = state.messages;
  const lastMessage = messages[messages.length - 1];

  // If the LLM makes a tool call, route to the "tools" node
  if (lastMessage && AIMessage.isInstance(lastMessage) && lastMessage.tool_calls?.length) {
    return "tools";
  }
  
  // Otherwise, we stop (route to END)
  return END;
};

// Node function to pause execution for Human-in-the-Loop (HITL) review
import { interrupt } from "@langchain/langgraph";

export const humanReview = (state: typeof AgentState.State) => {
  // The interrupt will pause execution here and surface the payload to the dashboard/client
  const reviewResult = interrupt({
    instruction: "Review the agent's proposed action before completing the interaction.",
    lastMessage: state.messages[state.messages.length - 1],
  });

  // When the graph is resumed, it will receive the human's input via the reviewResult
  // For now, we simply pass the state through
  return state;
};
