import { describe, it, expect } from "vitest";
import { buildSystemPrompt } from "@/lib/agent/prompts";
import type { BusinessProfile } from "@/lib/agent/business-context";

const BASE_PROFILE: BusinessProfile = {
  name: "Bilal's Pharmacy",
  type: "pharmacy",
  tone: "professional",
  jazzcash_available: false,
  jazzcash_number: null,
  support_phones: [],
  support_whatsapp_enabled: false,
  address: "Main Boulevard, Gulberg, Lahore",
  phone: "+923001112233",
};

const prompt = (overrides: Partial<BusinessProfile> = {}) =>
  buildSystemPrompt({ ...BASE_PROFILE, ...overrides }, "greeting");

describe("opening the conversation", () => {
  it("tells the agent what to do with a bare greeting", () => {
    const p = prompt();
    expect(p).toContain("Opening the Conversation");
    expect(p).toMatch(/assalam o alaikum/i);
  });

  it("forbids asking for personal details in the opening message", () => {
    const p = prompt();
    expect(p).toMatch(/NEVER ask for their name, phone number, or delivery address/i);
  });

  it("states the collection order, items first", () => {
    const p = prompt();
    expect(p).toMatch(/in this order/i);
    expect(p).toMatch(/must not be asked for their name, number, or address/i);
  });

  it("names the business in the opening examples rather than a placeholder", () => {
    expect(prompt()).toContain("Bilal's Pharmacy");
  });
});

describe("voice notes", () => {
  it("requires a read-back before acting on a transcript", () => {
    const p = prompt();
    expect(p).toMatch(/VOICE NOTE/);
    expect(p).toMatch(/repeat back what you understood/i);
  });

  it("tells the agent not to guess at nonsense transcripts", () => {
    expect(prompt()).toMatch(/do NOT guess/i);
  });
});

describe("confirmation", () => {
  it("keeps the 'acha is not a yes' carve-out", () => {
    expect(prompt()).toMatch(/acha/i);
    expect(prompt()).toMatch(/ACKNOWLEDGEMENT, not a confirmation/i);
  });
});

describe("security & domain boundaries", () => {
  it("never injects business_id or raw jazzcash_number into the system prompt", () => {
    const p = prompt({
      jazzcash_available: true,
      jazzcash_number: "03009876543",
    });
    expect(p).not.toContain("03009876543");
    expect(p).not.toMatch(/business_id/i);
    expect(p).toMatch(/create_draft_order/i);
  });

  it("enforces whole-number catalog quantities without fractional examples", () => {
    const p = prompt();
    expect(p).toMatch(/whole-number quantities/i);
    expect(p).not.toContain("dedh=1.5");
    expect(p).not.toContain("dhai=2.5");
  });
});

describe("rule numbering", () => {
  it("has no duplicate rule numbers", () => {
    const numbers = [...prompt().matchAll(/^(\d+)\. \*\*/gm)].map((m) => m[1]);
    expect(numbers.length).toBeGreaterThan(5);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("has no cross-reference pointing past the last rule", () => {
    const p = prompt();
    const rules = [...p.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
    const highest = Math.max(...rules);
    for (const ref of [...p.matchAll(/Rule (\d+)/g)].map((m) => Number(m[1]))) {
      expect(ref).toBeLessThanOrEqual(highest);
    }
  });
});
