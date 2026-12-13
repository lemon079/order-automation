import { Annotation, MessagesAnnotation } from "@langchain/langgraph";

// Business data is deliberately NOT part of conversation state — it is loaded
// fresh per invocation by loadBusinessProfile() and never checkpointed.

export type ConversationStage =
  | "greeting"
  | "gathering_items"
  | "gathering_address"
  | "confirming"
  | "finalized"
  | "cancelled";

export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,

  customer_phone: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  business_id: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  delivery_address: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  delivery_lat: Annotation<number | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  delivery_lng: Annotation<number | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  delivery_place_id: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  delivery_source: Annotation<
    "whatsapp_pin" | "geocoded" | "manual_pin" | "text_only" | null
  >({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  delivery_precision: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  pin_requested: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),

  stage: Annotation<ConversationStage>({
    reducer: (_prev, next) => next,
    default: () => "greeting",
  }),
});
