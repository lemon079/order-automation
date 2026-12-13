import { describe, it, expect } from "vitest";
import { AIMessage } from "@langchain/core/messages";
import { describePinnedLocation, type LocationShare } from "../helpers";
import { injectLocationIntoToolCall } from "@/lib/agent/location-inject";

const LIBERTY: LocationShare = { lat: 31.5163, lng: 74.3436, label: "Liberty Market, Lahore" };
const BARE: LocationShare = { lat: 31.5163, lng: 74.3436, label: null };

function makeDraftOrderMessage(deliveryAddress?: string): AIMessage {
  return new AIMessage({
    id: "msg-1",
    content: "",
    tool_calls: [
      {
        id: "call-1",
        name: "create_draft_order",
        args: {
          customer_name: "Ali",
          ...(deliveryAddress !== undefined ? { delivery_address: deliveryAddress } : {}),
        },
      },
    ],
  });
}

describe("describing a shared pin", () => {
  it("uses the place name when WhatsApp sends one", () => {
    expect(describePinnedLocation(LIBERTY)).toBe("Liberty Market, Lahore");
  });

  it("falls back to coordinates, not a placeholder phrase", () => {
    expect(describePinnedLocation(BARE)).toBe("Pinned location · 31.51630, 74.34360");
  });

  it("never emits the old placeholder", () => {
    for (const loc of [LIBERTY, BARE]) {
      expect(describePinnedLocation(loc)).not.toBe("Shared WhatsApp location");
    }
  });

  it("treats a blank or whitespace label as absent", () => {
    expect(describePinnedLocation({ ...BARE, label: "" })).toContain("Pinned location");
    expect(describePinnedLocation({ ...BARE, label: "   " })).toContain("Pinned location");
  });

  it("trims a padded label rather than storing the padding", () => {
    expect(describePinnedLocation({ ...BARE, label: "  Gulberg III  " })).toBe("Gulberg III");
  });

  it("rounds to metre precision instead of implying more accuracy than a pin has", () => {
    const noisy = describePinnedLocation({ lat: 31.516312345, lng: 74.343698765, label: null });
    expect(noisy).toBe("Pinned location · 31.51631, 74.34370");
  });
});

describe("address precedence when injecting a pinned location into create_draft_order", () => {
  it("overwrites model prose with the pin's own label", () => {
    const updated = injectLocationIntoToolCall(
      makeDraftOrderMessage("(the location you shared)"),
      {
        lat: LIBERTY.lat,
        lng: LIBERTY.lng,
        placeId: null,
        source: "whatsapp_pin",
        precision: null,
        address: describePinnedLocation(LIBERTY),
      },
    );

    expect(updated.tool_calls?.[0]?.args).toMatchObject({
      delivery_address: "Liberty Market, Lahore",
      delivery_lat: LIBERTY.lat,
      delivery_lng: LIBERTY.lng,
      delivery_source: "whatsapp_pin",
    });
  });

  it("overwrites model prose with the coordinate fallback for unlabelled pins", () => {
    const fallback = describePinnedLocation(BARE);
    const updated = injectLocationIntoToolCall(
      makeDraftOrderMessage("your shared location"),
      {
        lat: BARE.lat,
        lng: BARE.lng,
        placeId: null,
        source: "whatsapp_pin",
        precision: null,
        address: fallback,
      },
    );

    expect(updated.tool_calls?.[0]?.args.delivery_address).toBe(
      "Pinned location · 31.51630, 74.34360",
    );
  });

  it("keeps the model's argument when injected location carries no address", () => {
    const updated = injectLocationIntoToolCall(
      makeDraftOrderMessage("House 5, Gulberg"),
      {
        lat: BARE.lat,
        lng: BARE.lng,
        placeId: null,
        source: "whatsapp_pin",
        precision: null,
        address: null,
      },
    );

    expect(updated.tool_calls?.[0]?.args.delivery_address).toBe("House 5, Gulberg");
  });

  it("leaves non-order tool calls untouched while preserving message id", () => {
    const msg = new AIMessage({
      id: "msg-keep",
      content: "",
      tool_calls: [{ id: "tc-2", name: "search_products", args: { query: "panadol" } }],
    });
    const updated = injectLocationIntoToolCall(msg, {
      lat: BARE.lat,
      lng: BARE.lng,
      placeId: null,
      source: "whatsapp_pin",
      precision: null,
      address: "Liberty Market, Lahore",
    });

    expect(updated.id).toBe("msg-keep");
    expect(updated.tool_calls?.[0]?.args).toEqual({ query: "panadol" });
  });
});
