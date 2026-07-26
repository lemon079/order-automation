import { describe, it, expect } from "vitest";

/**
 * What gets written as the delivery address when a customer shares a pin.
 *
 * The bug this pins down: a real order was stored with a drop-off address of
 * "(the location you shared)" — a phrase that appears nowhere in the codebase,
 * because the *model* wrote it. Two things combined to allow that:
 *
 *   1. `create_draft_order` writes the address argument straight to the row, and
 *   2. the validation node preferred the model's argument over the value the
 *      webhook had already derived from the pin.
 *
 * So for a labelled pin the genuine place name from WhatsApp was discarded in
 * favour of conversational filler, and for an unlabelled pin the stored text was
 * a placeholder that told the driver nothing.
 *
 * Both helpers are duplicated here rather than imported: the route module pulls
 * in the Twilio client, the LangGraph graph and a Postgres pool at import time.
 */

interface LocationShare {
  lat: number;
  lng: number;
  label: string | null;
}

/** Mirrors describePinnedLocation() in the webhook route. */
function describePinnedLocation(location: LocationShare): string {
  if (location.label?.trim()) return location.label.trim();
  return `Pinned location · ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
}

/** Mirrors the whatsapp_pin branch of the validation node. */
function resolveAddress(
  stateAddress: string | undefined,
  modelArgument: string | undefined,
): string | undefined {
  return stateAddress ?? modelArgument;
}

const LIBERTY: LocationShare = { lat: 31.5163, lng: 74.3436, label: "Liberty Market, Lahore" };
const BARE: LocationShare = { lat: 31.5163, lng: 74.3436, label: null };

describe("describing a shared pin", () => {
  it("uses the place name when WhatsApp sends one", () => {
    expect(describePinnedLocation(LIBERTY)).toBe("Liberty Market, Lahore");
  });

  it("falls back to coordinates, not a placeholder phrase", () => {
    // A driver can paste coordinates into any map app. "Shared WhatsApp
    // location" — the old fallback — is not actionable and reads as a bug.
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

describe("address precedence for a pinned order", () => {
  it("keeps the pin's own label when the model also supplies prose", () => {
    // The regression: the model's phrasing used to win here.
    expect(resolveAddress("Liberty Market, Lahore", "(the location you shared)"))
      .toBe("Liberty Market, Lahore");
  });

  it("keeps the coordinate fallback over the model's prose", () => {
    expect(resolveAddress("Pinned location · 31.51630, 74.34360", "your shared location"))
      .toBe("Pinned location · 31.51630, 74.34360");
  });

  it("still accepts the model's argument when the webhook derived nothing", () => {
    // Not reachable through the webhook today, but the agent-test tab can seed
    // coordinates into state without an address.
    expect(resolveAddress(undefined, "House 5, Gulberg")).toBe("House 5, Gulberg");
  });

  it("yields undefined when neither side has anything", () => {
    expect(resolveAddress(undefined, undefined)).toBeUndefined();
  });
});
