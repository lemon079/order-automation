import { StateGraph, END, START, MemorySaver } from "@langchain/langgraph";
import { CallIntakeState, CallIntakeStateType } from "./state";
import { extractOrderNode } from "./nodes/extract-order";
import { validateOrderNode } from "./nodes/validate-order";
import { askClarificationNode } from "./nodes/ask-clarification";
import { routeAfterValidation } from "./nodes/route-edges";
import { saveToDbNode } from "./nodes/save-to-db";
import { assignDriverNode } from "./nodes/assign-driver";
import { sendConfirmationNode } from "./nodes/send-confirmation";
import { HumanMessage } from "@langchain/core/messages";

// Singleton MemorySaver checkpointer for stateful thread persistence
const checkpointer = new MemorySaver();

/**
 * Create and compile the call intake workflow graph
 *
 * Flow: START -> extractOrder -> validateOrder -> (conditional) -> saveToDb -> assignDriver -> sendConfirmation -> END OR clarify (askClarification -> END)
 */
export function createCallIntakeGraph() {
  const workflow = new StateGraph(CallIntakeState)
    .addNode("extractOrder", extractOrderNode)
    .addNode("validateOrder", validateOrderNode)
    .addNode("askClarification", askClarificationNode)
    .addNode("saveToDb", saveToDbNode)
    .addNode("assignDriver", assignDriverNode)
    .addNode("sendConfirmation", sendConfirmationNode)
    .addEdge(START, "extractOrder")
    .addEdge("extractOrder", "validateOrder")
    .addConditionalEdges("validateOrder", routeAfterValidation, {
      save: "saveToDb",
      clarify: "askClarification",
    })
    .addEdge("askClarification", END)
    .addEdge("saveToDb", "assignDriver")
    .addEdge("assignDriver", "sendConfirmation")
    .addEdge("sendConfirmation", END);

  return workflow.compile({ checkpointer });
}

/**
 * Execute the call intake workflow statefully per thread
 */
export async function executeCallIntake(
  transcriptId: string,
  transcript: string,
  threadId: string,
  phoneNumber: string,
  businessId: string,
): Promise<CallIntakeStateType> {
  const graph = createCallIntakeGraph();
  const config = { configurable: { thread_id: threadId } };

  // Fetch current thread state to check message count limits
  const state = await graph.getState(config);
  const existingMessages = state.values?.messages || [];

  // Task 2.5: Guard to reset thread if message count exceeds 20 messages
  if (existingMessages.length >= 20) {
    console.warn(`[LangGraph] Thread ${threadId} message count is ${existingMessages.length}. Resetting thread.`);
    
    // Clear checkpointer state for this thread
    const resetMessage = "⚠️ *We've exceeded the conversation limit (20 messages). Let's start over. What items do you need?*";
    
    await graph.updateState(config, {
      messages: [],
      extraction: null,
      validation: null,
      reply_text: resetMessage,
    });

    return {
      transcriptId,
      transcript,
      phone_number: phoneNumber,
      business_id: businessId,
      messages: [],
      currentStep: "reset",
      extraction: null,
      validation: null,
      dropoffGeo: null,
      reply_text: resetMessage,
      order_id: null,
      assigned_driver_id: null,
      error: null,
    };
  }

  // Invoke the graph statefully. LangGraph automatically merges values and appends messages
  const result = await graph.invoke(
    {
      transcriptId,
      transcript,
      phone_number: phoneNumber,
      business_id: businessId,
      messages: [new HumanMessage(transcript)],
      currentStep: "idle",
    },
    config
  );

  return result as CallIntakeStateType;
}

// Re-export types
export type {
  CallIntakeStateType,
  OrderExtraction,
  ValidationResult,
  ValidationIssue,
  OrderPriority,
} from "./state";
