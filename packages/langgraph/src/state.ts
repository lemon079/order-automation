import { Annotation } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";

/**
 * Order extraction result from call transcript
 */
export interface OrderExtraction {
  customerName: string | null;
  customerPhone: string | null;
  pickupAddress: string | null;
  dropoffAddress: string | null;
  items: Array<{
    name: string;
    quantity: number;
    notes?: string;
  }>;
  specialInstructions: string | null;
  confidenceScore: number;
}

/**
 * Issue types that the validation agent can detect
 */
export type ValidationIssueType =
  | "address_ambiguous"
  | "address_impossible"
  | "missing_customer_name"
  | "missing_customer_phone"
  | "missing_pickup_address"
  | "missing_dropoff_address"
  | "missing_items"
  | "invalid_phone_format"
  | "same_pickup_dropoff"
  | "unclear_items";

/**
 * Priority classification for orders
 */
export type OrderPriority = "urgent" | "normal" | "low";

/**
 * A single validation issue detected by the agent
 */
export interface ValidationIssue {
  type: ValidationIssueType;
  field: string;
  message: string;
  suggestedQuestion: string;
  severity: "error" | "warning";
}

/**
 * Structured drop-off location resolved by the geocode-and-verify step.
 * `source` is 'whatsapp_pin' when the customer shared a native location,
 * otherwise 'geocoded'. A null value means no coordinates were resolved.
 */
export interface DropoffGeo {
  lat: number;
  lng: number;
  placeId: string | null;
  precision: string;
  source: "whatsapp_pin" | "geocoded";
}

/**
 * Validation result from the validation agent
 */
export interface ValidationResult {
  isValid: boolean;
  issues: ValidationIssue[];
  priority: OrderPriority;
  priorityReason: string;
  summary: string;
}

/**
 * Call Intake Agent State
 * Used by the LangGraph workflow to process call transcripts
 */
export const CallIntakeState = Annotation.Root({
  // Input / Thread Context
  transcriptId: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),
  transcript: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),
  phone_number: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),
  business_id: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "",
  }),

  // Message history list for memory checkpointer
  messages: Annotation<BaseMessage[]>({
    reducer: (left?: BaseMessage[], right?: BaseMessage[] | BaseMessage) => {
      const leftArr = left ?? [];
      const rightArr = Array.isArray(right) ? right : right ? [right] : [];
      return [...leftArr, ...rightArr];
    },
    default: () => [],
  }),

  // Processing step status
  currentStep: Annotation<string>({
    reducer: (_, update) => update,
    default: () => "idle",
  }),

  // Extraction Output
  extraction: Annotation<OrderExtraction | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // Validation Output
  validation: Annotation<ValidationResult | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // Structured drop-off location resolved during validation (Fix 3).
  // Carried from validateOrderNode → saveToDbNode / order_drafts insert.
  dropoffGeo: Annotation<DropoffGeo | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // The output text to respond back with
  reply_text: Annotation<string | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // Saved order database ID
  order_id: Annotation<string | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // Assigned driver ID
  assigned_driver_id: Annotation<string | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),

  // Error handling
  error: Annotation<string | null>({
    reducer: (_, update) => update,
    default: () => null,
  }),
});

export type CallIntakeStateType = typeof CallIntakeState.State;
