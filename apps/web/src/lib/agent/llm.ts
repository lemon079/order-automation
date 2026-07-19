import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOllama } from "@langchain/ollama";
import { agentTools } from "./tools";

export const provider = (process.env.AGENT_MODEL_PROVIDER || "gemini").toLowerCase();

export const getModel = () => {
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

export const llm = getModel();
export const llmWithTools = llm.bindTools(agentTools);
