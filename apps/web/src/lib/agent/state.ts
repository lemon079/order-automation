import { Annotation, MessagesAnnotation } from "@langchain/langgraph";

// We use MessagesAnnotation.spec to get standard message tracking
// with automatic reducing (appending/updating messages)
export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
});
