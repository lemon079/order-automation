import { describe, it, expect } from "vitest";
import { formatToWhatsApp } from "../whatsapp-formatter";

describe("formatToWhatsApp", () => {
  it("preserves inline code without corrupting placeholders via bold regex", () => {
    expect(formatToWhatsApp("Order code: `ORD-123`")).toBe(
      "Order code: `ORD-123`",
    );
  });

  it("preserves fenced code blocks and skips markdown conversion inside them", () => {
    const input = "Summary:\n```\n**not bold** _not italic_ ### heading\n```\nDone.";
    expect(formatToWhatsApp(input)).toBe(input);
  });

  it("preserves multiple inline code spans alongside bold text", () => {
    expect(
      formatToWhatsApp("**Item** `A_1` and __Item__ `B_2`"),
    ).toBe("*Item* `A_1` and *Item* `B_2`");
  });

  it("converts nested header bold cleanly without double asterisks", () => {
    expect(formatToWhatsApp("### **Summary**")).toBe("*Summary*");
    expect(formatToWhatsApp("## __Order Details__")).toBe("*Order Details*");
    expect(formatToWhatsApp("# Plain Heading")).toBe("*Plain Heading*");
    expect(formatToWhatsApp("### **Order** Summary")).toBe("*Order Summary*");
  });

  it("converts markdown italics (*text*) to WhatsApp italics (_text_) before bold", () => {
    expect(formatToWhatsApp("This is *italic* and **bold**.")).toBe(
      "This is _italic_ and *bold*.",
    );
    expect(formatToWhatsApp("Keep _existing italic_ intact.")).toBe(
      "Keep _existing italic_ intact.",
    );
  });

  it("does not corrupt bullet lists or math multiplication with italic regex", () => {
    const input = "* Panadol Extra\n* Cough Syrup\nTotal: 2 * 250 = 500";
    expect(formatToWhatsApp(input)).toBe(input);
  });

  it("converts markdown links to label (url)", () => {
    expect(
      formatToWhatsApp("Track at [Order Status](https://example.com/track_1)"),
    ).toBe("Track at Order Status (https://example.com/track_1)");
  });

  it("converts strikethrough ~~text~~ to ~text~", () => {
    expect(formatToWhatsApp("Price ~~Rs. 500~~ Rs. 450")).toBe(
      "Price ~Rs. 500~ Rs. 450",
    );
  });

  it("returns empty string unchanged", () => {
    expect(formatToWhatsApp("")).toBe("");
  });
});
