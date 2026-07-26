import { describe, it, expect } from "vitest";
import { formatPhoneForDisplay, normalizePhone } from "@repo/shared/phone";

/**
 * The storage/display split: one canonical E.164 form in the database, a
 * local-looking string on screen. These pin the boundary in both directions.
 */
describe("formatPhoneForDisplay", () => {
  it("shows a Pakistani mobile the way a local reads it", () => {
    expect(formatPhoneForDisplay("+923001234567")).toBe("0300 1234567");
  });

  it("tidies input that is already national", () => {
    expect(formatPhoneForDisplay("03001234567")).toBe("0300 1234567");
    expect(formatPhoneForDisplay("0300-1234567")).toBe("0300 1234567");
    expect(formatPhoneForDisplay("0300 123 4567")).toBe("0300 1234567");
  });

  it("strips the whatsapp channel prefix", () => {
    expect(formatPhoneForDisplay("whatsapp:+923001234567")).toBe("0300 1234567");
  });

  it("keeps non-Pakistani numbers international — a fake leading 0 would not dial", () => {
    const out = formatPhoneForDisplay("+15551234567");
    expect(out.startsWith("+1")).toBe(true);
    expect(out.startsWith("0")).toBe(false);
  });

  it("keeps the trunk 0 for a Pakistani landline without inventing grouping", () => {
    expect(formatPhoneForDisplay("+924235551234")).toBe("04235551234");
  });

  it("falls back for missing input", () => {
    expect(formatPhoneForDisplay(null, "—")).toBe("—");
    expect(formatPhoneForDisplay(undefined, "Not provided")).toBe("Not provided");
    expect(formatPhoneForDisplay("", "—")).toBe("—");
  });

  it("still shows an unparseable value rather than hiding it", () => {
    // Default fallback is the raw input: a bad number in the DB should be
    // visible to whoever has to fix it, not silently blank.
    expect(formatPhoneForDisplay("12345")).toBe("12345");
    expect(formatPhoneForDisplay("12345", "—")).toBe("—");
  });

  it("is display-only — never produces something dialable as-is", () => {
    const display = formatPhoneForDisplay("+923001234567");
    expect(display).not.toContain("+");
    // …while the stored value stays the canonical form used for tel:/Twilio.
    expect(normalizePhone(display)).toBe("+923001234567");
  });

  it("round-trips: format then normalize returns the original", () => {
    for (const n of ["+923001234567", "+923238410095", "+923259755868"]) {
      expect(normalizePhone(formatPhoneForDisplay(n))).toBe(n);
    }
  });
});

describe("normalizePhone (storage side)", () => {
  it("collapses every Pakistani spelling onto one canonical value", () => {
    const forms = ["0300 1234567", "0300-1234567", "3001234567", "923001234567", "+92 300 1234567"];
    const canonical = forms.map((f) => normalizePhone(f));
    expect(new Set(canonical).size).toBe(1);
    expect(canonical[0]).toBe("+923001234567");
  });

  it("rejects what cannot be a number", () => {
    expect(normalizePhone("not a phone")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
});
