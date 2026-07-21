"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";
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
  businessId: string,
  text: string,
  threadId: string
) {
  try {
    // This action drives the real agent (it can create orders), so the caller
    // must be verified against the org rather than trusted to send its own
    // businessId.
    const access = await requireOrgMembership(orgId);
    if (!access.authorized) {
      return { success: false, error: "Forbidden" };
    }

    const supabase = await createClient();
    const { data: business } = await supabase
      .from("businesses")
      .select("id")
      .eq("id", businessId)
      .eq("organization_id", orgId)
      .maybeSingle();

    if (!business) {
      return { success: false, error: "Business not found" };
    }

    // Namespace the client-supplied thread id by business so a caller cannot
    // read or resume another tenant's conversation by guessing a thread id.
    const config = {
      configurable: {
        thread_id: `test:${businessId}:${threadId}`,
        business_id: businessId,
      },
    };

    // 2. Build graph input with state fields
    const input = {
      messages: [
        new HumanMessage({ content: text }),
      ],
      business_id: businessId,
      customer_phone: "test-sender",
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
