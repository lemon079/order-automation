import { describe, it, expect, vi } from "vitest";
import { AIMessage } from "@langchain/core/messages";
import {
  getNavigationUrl,
  getLocationTrust,
  classifyGeocodeForBackfill,
  geocodeAddress,
  isLowPrecision,
  normalizePrecision,
  type GeocodeResult,
} from "@repo/shared";
import { injectLocationIntoToolCall } from "../location-inject";

// A minimal Google Geocoding API response fixture with a given location_type.
function geocodeFixture(location_type: string) {
  return {
    ok: true,
    json: async () => ({
      status: "OK",
      results: [
        {
          geometry: {
            location: { lat: 31.5204, lng: 74.3587 },
            location_type,
          },
          place_id: "PLACE_123",
          formatted_address: "Lahore, Pakistan",
        },
      ],
    }),
  } as Response;
}

describe("getNavigationUrl — coordinates win over text", () => {
  it("uses a lat,lng destination when coordinates are present, even with text", () => {
    const url = getNavigationUrl({
      dropoff_lat: 31.5204,
      dropoff_lng: 74.3587,
      dropoff_address: "near the big mosque",
    });
    expect(url).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=31.5204,74.3587",
    );
    expect(url).not.toContain("query=");
  });

  it("falls back to a text search when there are no coordinates", () => {
    const url = getNavigationUrl({ dropoff_address: "DHA Lahore" });
    expect(url).toBe(
      "https://www.google.com/maps/search/?api=1&query=DHA%20Lahore",
    );
  });

  it("returns empty string for missing / placeholder addresses (graceful fallback)", () => {
    expect(getNavigationUrl({ dropoff_address: "" })).toBe("");
    expect(getNavigationUrl({ dropoff_address: "Not Provided" })).toBe("");
    expect(getNavigationUrl({})).toBe("");
  });
});

describe("geocode precision downgrade", () => {
  it("returns APPROXIMATE precision and is treated as low precision (validation-error tier)", async () => {
    const fetchImpl = vi.fn(async () => geocodeFixture("APPROXIMATE"));
    const result = await geocodeAddress("somewhere vague", {
      apiKey: "test-key",
      fetchImpl,
    });
    expect(result?.precision).toBe("APPROXIMATE");
    // isLowPrecision is what escalates the intake validation issue to error.
    expect(isLowPrecision(result?.precision)).toBe(true);
  });

  it("a ROOFTOP hit is high precision (does not trigger the error)", async () => {
    const fetchImpl = vi.fn(async () => geocodeFixture("ROOFTOP"));
    const result = await geocodeAddress("12 Main St", {
      apiKey: "test-key",
      fetchImpl,
    });
    expect(result?.precision).toBe("ROOFTOP");
    expect(isLowPrecision(result?.precision)).toBe(false);
  });

  it("returns null (never throws) with no key configured", async () => {
    const result = await geocodeAddress("anywhere", { apiKey: "" });
    expect(result).toBeNull();
  });

  it("normalizes unknown precision to the conservative worst case", () => {
    expect(normalizePrecision(undefined)).toBe("APPROXIMATE");
    expect(normalizePrecision("SOMETHING_NEW")).toBe("APPROXIMATE");
    expect(normalizePrecision("ROOFTOP")).toBe("ROOFTOP");
  });
});

describe("WhatsApp location-pin ingestion sets dropoff_source", () => {
  it("injects pin coordinates + source into the create_draft_order tool call", () => {
    const msg = new AIMessage({
      content: "",
      id: "ai-1",
      tool_calls: [
        {
          id: "call-1",
          name: "create_draft_order",
          args: { customer_name: "Ali", items: [{ name: "x", quantity: 1 }] },
        },
      ],
    });

    const injected = injectLocationIntoToolCall(msg, {
      lat: 31.5,
      lng: 74.3,
      placeId: "P1",
      source: "whatsapp_pin",
      precision: null,
      address: "Pinned location · 31.50000, 74.30000",
    });

    const args = injected.tool_calls?.[0].args as Record<string, unknown>;
    expect(args.delivery_source).toBe("whatsapp_pin");
    expect(args.delivery_lat).toBe(31.5);
    expect(args.delivery_lng).toBe(74.3);
    expect(args.delivery_address).toBe("Pinned location · 31.50000, 74.30000");
    // Same id ⇒ the reducer replaces the message rather than duplicating it.
    expect(injected.id).toBe("ai-1");
  });

  it("always overrides LLM placeholder delivery_address with authoritative pin address", () => {
    const msg = new AIMessage({
      content: "",
      id: "ai-2",
      tool_calls: [
        {
          id: "call-2",
          name: "create_draft_order",
          args: {
            customer_name: "Ali",
            delivery_address: "(the location you shared)",
            items: [{ name: "Panadol Extra", quantity: 1 }],
          },
        },
      ],
      additional_kwargs: { thought_signature: "sig-xyz" },
      response_metadata: { model_name: "gemini-2.5-flash" },
      usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
    });

    const injected = injectLocationIntoToolCall(msg, {
      lat: 31.5112,
      lng: 74.3422,
      placeId: "P2",
      source: "whatsapp_pin",
      precision: null,
      address: "Liberty Market, Lahore",
    });

    const args = injected.tool_calls?.[0].args as Record<string, unknown>;
    expect(args.delivery_address).toBe("Liberty Market, Lahore");
    expect(injected.additional_kwargs).toEqual({ thought_signature: "sig-xyz" });
    expect(injected.response_metadata).toEqual({ model_name: "gemini-2.5-flash" });
    expect(injected.usage_metadata).toEqual({
      input_tokens: 10,
      output_tokens: 5,
      total_tokens: 15,
    });
  });

  it("a whatsapp_pin with coordinates reads as verified in the trust badge", () => {
    expect(
      getLocationTrust({ source: "whatsapp_pin", lat: 31.5, lng: 74.3 }),
    ).toBe("verified");
  });

  it("text_only and coordinate-less locations are unverified", () => {
    expect(getLocationTrust({ source: "text_only", lat: 1, lng: 1 })).toBe(
      "unverified",
    );
    expect(getLocationTrust({ source: "geocoded" })).toBe("unverified");
    expect(
      getLocationTrust({ source: "geocoded", precision: "APPROXIMATE", lat: 1, lng: 1 }),
    ).toBe("unverified");
    expect(
      getLocationTrust({ source: "geocoded", precision: "ROOFTOP", lat: 1, lng: 1 }),
    ).toBe("verified");
  });
});

describe("backfill precision-flagging logic", () => {
  const good: GeocodeResult = {
    lat: 1,
    lng: 2,
    placeId: "P",
    precision: "ROOFTOP",
    formattedAddress: "x",
  };
  const approx: GeocodeResult = { ...good, precision: "APPROXIMATE" };

  it("flags a null geocode as text_only needing review", () => {
    const c = classifyGeocodeForBackfill(null);
    expect(c.source).toBe("text_only");
    expect(c.needsReview).toBe(true);
    expect(c.lat).toBeNull();
  });

  it("flags an APPROXIMATE geocode for review but keeps its coordinates", () => {
    const c = classifyGeocodeForBackfill(approx);
    expect(c.source).toBe("geocoded");
    expect(c.precision).toBe("APPROXIMATE");
    expect(c.needsReview).toBe(true);
    expect(c.lat).toBe(1);
  });

  it("does not flag a precise geocode", () => {
    const c = classifyGeocodeForBackfill(good);
    expect(c.source).toBe("geocoded");
    expect(c.needsReview).toBe(false);
  });
});
