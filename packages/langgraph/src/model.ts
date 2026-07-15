import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

/**
 * Create the LLM used by the call-intake graph nodes.
 *
 * Uses Google Gemini 2.5 Flash via the official LangChain integration
 * (`@langchain/google-genai`). Set the API key in the environment:
 *
 *   GOOGLE_API_KEY=your-key   (get one at https://aistudio.google.com/apikey)
 */
export function createModel() {
  return new ChatGoogleGenerativeAI({
    model: "gemini-2.5-flash",
    temperature: 0.3,
    apiKey: process.env.GOOGLE_API_KEY,
  });
}
