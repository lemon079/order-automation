import { describe, it, expect } from "vitest";
import { buildSystemPrompt } from "@/lib/agent/prompts";

/**
 * Prompt-level guards for behaviour that was actually observed going wrong.
 *
 * These are deterministic and cost nothing — they assert the instruction is
 * present, not that the model obeys it. Model behaviour is checked separately
 * by the live probes in `scratch/test-greeting.mjs` and
 * `scratch/test-roman-urdu.mjs`, which need an API key and quota.
 *
 * The value here is regression protection: each rule below exists because the
 * agent misbehaved without it, and a well-meaning edit that trims the prompt
 * would silently bring the bug back.
 */

const prompt = () => buildSystemPrompt(
  { name: "Bilal's Pharmacy", type: "pharmacy", tone: "friendly" } as never,
  "greeting",
  "biz-123",
);

describe("opening the conversation", () => {
  // Observed bug: "hi" was answered with "May I have your name and a contact
  // number for the delivery?" — 0 of 5 greetings handled correctly. The prompt
  // had no opening guidance at all, so the model followed the strongest signal
  // it could see, which was Rule 3's list of things to collect.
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
    // Rule 3 must say items come before name/number/address.
    expect(p).toMatch(/in this order/i);
    expect(p).toMatch(/must not be asked for their name, number, or address/i);
  });

  it("names the business in the opening examples rather than a placeholder", () => {
    expect(prompt()).toContain("Bilal's Pharmacy");
  });
});

describe("voice notes", () => {
  // Speech-to-text fabricates orders from inaudible audio (5/5 runs against
  // silence produced invented orders). The only real guard is the agent reading
  // the transcript back before acting on it.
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
    // "acha" means "I see" far more often than "yes"; treating it as consent
    // placed orders the customer never agreed to.
    expect(prompt()).toMatch(/acha/i);
    expect(prompt()).toMatch(/ACKNOWLEDGEMENT, not a confirmation/i);
  });
});

describe("rule numbering", () => {
  it("has no duplicate rule numbers", () => {
    // Inserting the voice rule once produced two "6." rules, which makes the
    // cross-references ("see Rule 7") point at the wrong thing.
    const numbers = [...prompt().matchAll(/^(\d+)\. \*\*/gm)].map(m => m[1]);
    expect(numbers.length).toBeGreaterThan(5);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("has no cross-reference pointing past the last rule", () => {
    const p = prompt();
    const rules = [...p.matchAll(/^(\d+)\. \*\*/gm)].map(m => Number(m[1]));
    const highest = Math.max(...rules);
    for (const ref of [...p.matchAll(/Rule (\d+)/g)].map(m => Number(m[1]))) {
      expect(ref).toBeLessThanOrEqual(highest);
    }
  });
});
