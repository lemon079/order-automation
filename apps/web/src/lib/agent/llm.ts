import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOllama } from "@langchain/ollama";
import { agentTools } from "./tools";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export function getGeminiModelId(): string {
  return process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
}

export function getProviderName(): string {
  return (process.env.AGENT_MODEL_PROVIDER || "gemini").toLowerCase();
}

export function getModel() {
  if (getProviderName() === "ollama") {
    return new ChatOllama({
      model: process.env.OLLAMA_MODEL || "gpt-oss:20b-cloud",
      baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
      temperature: 0.3,
    });
  }

  return new ChatGoogleGenerativeAI({
    model: getGeminiModelId(),
    temperature: 0.3,
    apiKey: process.env.GOOGLE_API_KEY,
  });
}

/**
 * Construct a fresh model instance bound to agent tools per invocation to avoid
 * cross-tenant `systemInstruction` mutation races on shared ChatGoogleGenerativeAI clients.
 */
export function getAgentModelWithTools() {
  return getModel().bindTools(agentTools);
}
