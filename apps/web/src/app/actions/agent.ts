"use server";

import { randomUUID } from "node:crypto";
import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";
import { getAppGraph } from "@/lib/agent/graph";
import { HumanMessage, type BaseMessage } from "@langchain/core/messages";

const MAX_MESSAGE_LENGTH = 2000;
const THREAD_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export interface SerializedMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

function extractMessageText(content: BaseMessage["content"]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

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

function serializeMessages(messages: BaseMessage[]): SerializedMessage[] {
  const serialized: SerializedMessage[] = [];

  for (const msg of messages) {
    const type = msg.type || msg._getType?.() || "";
    if (type !== "human" && type !== "ai" && type !== "assistant") {
      continue;
    }

    const content = extractMessageText(msg.content).trim();
    if (!content) {
      // Skip tool-only assistant turns with no customer-facing text.
      continue;
    }

    serialized.push({
      id: msg.id || randomUUID(),
      role: type === "human" ? "user" : "assistant",
      content,
    });
  }

  return serialized;
}

export async function sendMessageToAgent(
  orgId: string,
  businessId: string,
  text: string,
  threadId: string,
  dryRun: boolean = true,
): Promise<
  | { success: true; messages: SerializedMessage[] }
  | { success: false; error: string }
> {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    return {
      success: false,
      error: "Agent Test is disabled in production.",
    };
  }

  try {
    const trimmedText = text.trim();
    if (trimmedText.length < 1 || trimmedText.length > MAX_MESSAGE_LENGTH) {
      return {
        success: false,
        error: `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
      };
    }

    if (!THREAD_ID_RE.test(threadId)) {
      return { success: false, error: "Invalid thread ID." };
    }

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

    const config = {
      recursionLimit: 10,
      configurable: {
        thread_id: `test:${businessId}:${threadId}`,
        business_id: businessId,
        dry_run: dryRun,
      },
    };

    const input = {
      messages: [new HumanMessage({ content: trimmedText })],
      business_id: businessId,
      customer_phone: "test-sender",
    };

    const appGraph = await getAppGraph();
    const result = await appGraph.invoke(input, config);

    const state = await appGraph.getState(config);
    const stateValues = state.values as { messages?: BaseMessage[] };
    const history = stateValues.messages ?? result.messages ?? [];

    return {
      success: true,
      messages: serializeMessages(history),
    };
  } catch (error: unknown) {
    console.error("Error in sendMessageToAgent Server Action:", error);
    return {
      success: false,
      error: "Unable to process your message right now. Please try again.",
    };
  }
}
