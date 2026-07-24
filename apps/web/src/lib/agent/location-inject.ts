import { AIMessage } from "@langchain/core/messages";
import type { LocationSource } from "@repo/shared";

export interface InjectedLocation {
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  source: LocationSource;
  precision: string | null;
  address?: string | null;
}

/**
 * Return a copy of an AIMessage with the resolved coordinates injected into its
 * `create_draft_order` tool call, so the (stateless) tool persists a real point.
 * Reusing the same message id means the LangGraph messages reducer replaces the
 * message in place rather than appending a duplicate.
 *
 * Pure and side-effect free — extracted from the validation node so it can be
 * unit-tested without booting the LLM graph.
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
            ...(loc.address && !tc.args.delivery_address
              ? { delivery_address: loc.address }
              : {}),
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
  });
}
