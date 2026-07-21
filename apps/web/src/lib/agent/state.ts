import { Annotation, MessagesAnnotation } from "@langchain/langgraph";

export interface BusinessContext {
  name: string;
  type: string;   // "restaurant" | "pharmacy" | custom string
  tone: string;   // "casual" | "professional" | "friendly"
  /** True only when the business has a JazzCash number configured. */
  jazzcash_available?: boolean;
}

export interface ExtractedItem {
  name: string;
  quantity: number;
  price: number;
}

export type ConversationStage =
  | "greeting"
  | "gathering_items"
  | "gathering_address"
  | "confirming"
  | "finalized"
  | "cancelled";

export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,

  // The customer's WhatsApp phone number (e.g. "whatsapp:+923001234567")
  customer_phone: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  // The UUID of the business this conversation belongs to
  business_id: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  // Fetched from the DB on the first turn; contains name, type, tone
  business_context: Annotation<BusinessContext | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Which business the cached business_context was fetched for. Lets
  // initializeContext detect a stale context instead of greeting the customer
  // as the wrong business.
  context_business_id: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  // Items the customer has mentioned so far (populated by the LLM)
  extracted_items: Annotation<ExtractedItem[] | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Delivery address (null until provided)
  delivery_address: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Customer's name (null until provided)
  customer_name: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Current conversation stage
  stage: Annotation<ConversationStage>({
    reducer: (_prev, next) => next,
    default: () => "greeting",
  }),
});
