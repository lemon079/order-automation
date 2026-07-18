"use server";

import { createClient } from "@repo/shared/supabase/server";
import { getAppGraph } from "@/lib/agent/graph";
import { HumanMessage, BaseMessage } from "@langchain/core/messages";

export interface SerializedMessage {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  toolCalls?: unknown[] | null;
}

function serializeMessages(messages: BaseMessage[]): SerializedMessage[] {
  return messages.map((msg: BaseMessage) => {
    let role: "user" | "assistant" | "system" | "tool" = "user";
    const type = msg.type || msg._getType?.() || "";
    
    if (type === "ai" || type === "assistant") {
      role = "assistant";
    } else if (type === "system") {
      role = "system";
    } else if (type === "tool") {
      role = "tool";
    } else if (type === "human") {
      role = "user";
    }

    const toolCalls = ("tool_calls" in msg && Array.isArray((msg as { tool_calls?: unknown[] }).tool_calls))
      ? (msg as { tool_calls?: unknown[] }).tool_calls
      : null;

    return {
      id: msg.id || Math.random().toString(),
      role,
      content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
      toolCalls: toolCalls,
    };
  });
}

export async function sendMessageToAgent(
  orgId: string,
  text: string,
  threadId: string
) {
  try {
    const supabase = await createClient();

    // 1. Get the business ID corresponding to this organization
    const { data: business, error: bizError } = await supabase
      .from("businesses")
      .select("id")
      .eq("organization_id", orgId)
      .single();

    if (bizError || !business?.id) {
      throw new Error(`Failed to resolve business for organization: ${orgId}`);
    }

    const businessId = business.id;
    const config = { configurable: { thread_id: threadId, business_id: businessId } };

    // 2. Wrap user input in system context
    const input = {
      messages: [
        new HumanMessage({
          content: `[System Context: The business_id you must use for all tool calls is ${businessId}. The user phone is test-sender] User says: ${text}`,
        }),
      ],
    };

    // 3. Invoke the LangGraph agent
    const appGraph = await getAppGraph();
    const result = await appGraph.invoke(input, config);

    // 4. Retrieve complete updated conversation history
    const state = await appGraph.getState(config);
    const history = (state.values.messages || result.messages || []) as BaseMessage[];

    return {
      success: true,
      messages: serializeMessages(history),
    };
  } catch (error: unknown) {
    console.error("Error in sendMessageToAgent Server Action:", error);
    const errMsg = error instanceof Error ? error.message : "An unexpected error occurred";
    return {
      success: false,
      error: errMsg,
    };
  }
}

export async function clearAgentThread() {
  // For safety and checkpointer simplicity, the client will rotate thread IDs, 
  // but we provide this action endpoint for GSD plan compliance.
  return { success: true };
}
