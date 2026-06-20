import { CallIntakeStateType } from "../state";
import { AIMessage } from "@langchain/core/messages";

/**
 * Node that formats the follow-up response for missing required fields
 */
export async function askClarificationNode(
  state: CallIntakeStateType,
): Promise<Partial<CallIntakeStateType>> {
  const errors = state.validation?.issues.filter((i) => i.severity === "error") || [];

  if (errors.length === 0) {
    const defaultResponse = "Thank you! We've received your order details and are processing it.";
    return {
      reply_text: defaultResponse,
      messages: [new AIMessage(defaultResponse)],
    };
  }

  // Compile missing required questions
  const questions = errors.map((e) => e.suggestedQuestion);
  
  const replyText = `⚠️ *We need a bit more information to process your order:*\n\n` +
    questions.map((q, idx) => `${idx + 1}. ${q}`).join("\n") +
    `\n\nPlease reply with these details. 📝`;

  return {
    reply_text: replyText,
    messages: [new AIMessage(replyText)],
    currentStep: "awaiting_response",
  };
}
