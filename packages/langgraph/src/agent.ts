import { MemorySaver } from "@langchain/langgraph";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { createModel } from "./model";
import { createOrderTool, checkOrderStatusTool, getMenuTool } from "./tools";
import { HumanMessage } from "@langchain/core/messages";

// Singleton MemorySaver checkpointer for stateful thread persistence
const checkpointer = new MemorySaver();

const SYSTEM_PROMPT = `You are a helpful AI customer service assistant for a delivery business.
Your goal is to help customers via WhatsApp. You can:
1. Show them the menu using the get_menu tool.
2. Help them place an order using the create_order tool. You MUST ask for their delivery address and exactly what they want before creating an order. Do not create an order with missing or ambiguous details.
3. Check the status of their order using the check_order_status tool.

Be concise, polite, and helpful. Do not use markdown formatting like **bold** excessively since this is SMS/WhatsApp.`;

/**
 * Create and compile the WhatsApp agent dynamically based on context.
 */
export function createWhatsAppAgent(businessId: string, phoneNumber: string) {
  const llm = createModel();
  
  const tools = [
    createOrderTool(businessId, phoneNumber),
    checkOrderStatusTool(businessId, phoneNumber),
    getMenuTool(businessId)
  ];

  return createReactAgent({
    llm,
    tools,
    checkpointSaver: checkpointer,
    stateModifier: SYSTEM_PROMPT
  });
}

/**
 * Execute the WhatsApp agent statefully per thread
 */
export async function executeWhatsAppAgent(
  transcript: string,
  threadId: string,
  phoneNumber: string,
  businessId: string,
): Promise<{ reply_text: string }> {
  const graph = createWhatsAppAgent(businessId, phoneNumber);
  const config = { configurable: { thread_id: threadId } };

  // Fetch current thread state to check message count limits
  const state = await graph.getState(config);
  const existingMessages = state.values?.messages || [];

  if (existingMessages.length >= 20) {
    console.log(`[LangGraph] Thread ${threadId} exceeded 20 messages. Resetting thread.`);
  }

  // Invoke the graph with the user's message
  const result = await graph.invoke(
    { messages: [new HumanMessage(transcript)] },
    config
  );

  // The final message is the assistant's response
  const messages = result.messages;
  const lastMessage = messages[messages.length - 1];

  return {
    reply_text: lastMessage.content as string,
  };
}
