import { describe, it, expect } from "vitest";

/**
 * Inbound-attachment routing (TODO 5a).
 *
 * A WhatsApp voice note arrives as NumMedia=1 with an EMPTY Body. Before this,
 * that empty string went straight to the agent and the customer got a confused
 * reply. These cases pin the decision: reply with guidance when there is nothing
 * readable, but never swallow a message that does carry text or a location.
 *
 * The predicate and copy are duplicated here rather than exported from the route
 * module — importing it would pull in the Twilio client, the LangGraph graph and
 * a Postgres pool at test time.
 */
function shouldAnswerWithMediaGuidance(
  media: { count: number; contentType: string | null } | null,
  body: string,
  location: unknown | null,
): boolean {
  return Boolean(media && media.count > 0 && !body.trim() && !location);
}

function unsupportedMediaReply(contentType: string | null): string {
  const isAudio = (contentType ?? "").startsWith("audio");
  return isAudio
    ? "Sorry, I can't listen to voice notes yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi voice note nahi sun sakta. Apna order likh kar bhej dein, main foran le leta hoon."
    : "Sorry, I can't open attachments yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi attachment nahi khol sakta. Apna order likh kar bhej dein, main foran le leta hoon.";
}

const voiceNote = { count: 1, contentType: "audio/ogg; codecs=opus" };
const photo = { count: 1, contentType: "image/jpeg" };

describe("inbound media routing", () => {
  it("answers a bare voice note with guidance instead of running the agent", () => {
    expect(shouldAnswerWithMediaGuidance(voiceNote, "", null)).toBe(true);
  });

  it("answers a bare photo (e.g. a prescription) with guidance", () => {
    expect(shouldAnswerWithMediaGuidance(photo, "", null)).toBe(true);
  });

  it("still runs the agent for a captioned photo — the caption is a real order", () => {
    expect(shouldAnswerWithMediaGuidance(photo, "2 panadol bhej dein", null)).toBe(false);
  });

  it("never intercepts an ordinary text message", () => {
    expect(shouldAnswerWithMediaGuidance(null, "mujhe 2 burger chahiye", null)).toBe(false);
  });

  it("never intercepts a shared location pin", () => {
    expect(shouldAnswerWithMediaGuidance(null, "", { lat: 31.5, lng: 74.3 })).toBe(false);
  });

  it("does not intercept when media is attached alongside a location", () => {
    expect(shouldAnswerWithMediaGuidance(photo, "", { lat: 31.5, lng: 74.3 })).toBe(false);
  });

  it("treats whitespace-only text as no text", () => {
    expect(shouldAnswerWithMediaGuidance(voiceNote, "   \n ", null)).toBe(true);
  });

  it("names the right medium and answers bilingually", () => {
    const audio = unsupportedMediaReply("audio/ogg; codecs=opus");
    expect(audio).toContain("voice notes");
    expect(audio).toContain("voice note nahi sun sakta"); // Roman Urdu half

    const image = unsupportedMediaReply("image/jpeg");
    expect(image).toContain("attachments");
    expect(image).not.toContain("voice notes");
  });

  it("falls back to the generic wording when Twilio sends no content type", () => {
    expect(unsupportedMediaReply(null)).toContain("attachments");
  });
});
