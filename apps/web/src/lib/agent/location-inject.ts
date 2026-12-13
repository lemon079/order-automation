import { AIMessage } from "@langchain/core/messages";
import type { LocationSource } from "@repo/shared";

export interface InjectedLocation {
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  source: LocationSource;
  precision: string | null;
  address?: string | null;
  customerPhone?: string | null;
}

/**
 * Return a copy of an AIMessage with resolved coordinates injected into its
 * `create_draft_order` tool call, reusing the message id so the LangGraph
 * reducer replaces it in place.
 */
export function injectLocationIntoToolCall(
  lastMessage: AIMessage,
  loc: InjectedLocation,
): AIMessage {
  const tool_calls = (lastMessage.tool_calls ?? []).map((tc) =>
    tc.name === "create_draft_order"
      ? {
          ...tc,
          args: {
            ...tc.args,
            ...(loc.address ? { delivery_address: loc.address } : {}),
            ...(loc.customerPhone ? { customer_phone: loc.customerPhone } : {}),
            delivery_lat: loc.lat ?? undefined,
            delivery_lng: loc.lng ?? undefined,
            delivery_place_id: loc.placeId ?? undefined,
            delivery_source: loc.source,
            delivery_precision: loc.precision ?? undefined,
          },
        }
      : tc,
  );

  return new AIMessage({
    content: lastMessage.content,
    id: lastMessage.id,
    tool_calls,
    additional_kwargs: lastMessage.additional_kwargs,
    response_metadata: lastMessage.response_metadata,
    usage_metadata: lastMessage.usage_metadata,
  });
}
