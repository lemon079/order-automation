import { describe, it, expect } from "vitest";
import { isSupportedAudio } from "@/lib/agent/transcribe";

/**
 * Inbound-attachment routing (TODO 5a + 5b).
 *
 * A WhatsApp voice note arrives as NumMedia=1 with an EMPTY Body. Originally
 * that empty string went straight to the agent and drew a confused reply (5a);
 * now an audio attachment is transcribed and the transcript is used as the
 * message (5b). These cases pin both halves: audio takes the transcription
 * path, everything else still gets honest guidance, and a message carrying real
 * text or a location is never intercepted at all.
 *
 * The predicates and copy are duplicated here rather than exported from the
 * route module — importing it would pull in the Twilio client, the LangGraph
 * graph and a Postgres pool at test time. `isSupportedAudio` IS imported,
 * because transcribe.ts has no such side effects.
 */
function isBareAttachment(
  media: { count: number; contentType: string | null } | null,
  body: string,
  location: unknown | null,
): boolean {
  return Boolean(media && media.count > 0 && !body.trim() && !location);
}

/** Does this bare attachment get sent to transcription rather than refused? */
function takesTranscriptionPath(
  media: { count: number; contentType: string | null; url: string | null } | null,
  body: string,
  location: unknown | null,
): boolean {
  return (
    isBareAttachment(media, body, location) &&
    Boolean(media?.url) &&
    isSupportedAudio(media?.contentType)
  );
}

function unsupportedMediaReply(contentType: string | null): string {
  const isAudio = (contentType ?? "").startsWith("audio");
  return isAudio
    ? "Sorry, I couldn't make out that voice note 🙏 Please try again or type your order.\n\nMaazrat, woh voice note samajh nahi aaya. Dobara bhejein ya apna order likh dein."
    : "Sorry, I can't open attachments yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi attachment nahi khol sakta. Apna order likh kar bhej dein, main foran le leta hoon.";
}

const MEDIA_URL = "https://api.twilio.com/2010-04-01/Accounts/ACxxx/Messages/MMxxx/Media/MExxx";
const voiceNote = { count: 1, contentType: "audio/ogg; codecs=opus", url: MEDIA_URL };
const photo = { count: 1, contentType: "image/jpeg", url: MEDIA_URL };

describe("inbound media routing", () => {
  it("sends a bare voice note to transcription", () => {
    expect(takesTranscriptionPath(voiceNote, "", null)).toBe(true);
  });

  it("does not try to transcribe a photo", () => {
    expect(takesTranscriptionPath(photo, "", null)).toBe(false);
    expect(isBareAttachment(photo, "", null)).toBe(true); // still gets guidance
  });

  it("cannot transcribe when Twilio sent no media URL", () => {
    // Guards a null-URL fetch, which would throw inside the background task.
    expect(takesTranscriptionPath({ ...voiceNote, url: null }, "", null)).toBe(false);
  });

  it("still runs the agent for a captioned photo — the caption is a real order", () => {
    expect(isBareAttachment(photo, "2 panadol bhej dein", null)).toBe(false);
  });

  it("never intercepts an ordinary text message", () => {
    expect(isBareAttachment(null, "mujhe 2 burger chahiye", null)).toBe(false);
  });

  it("never intercepts a shared location pin", () => {
    expect(isBareAttachment(null, "", { lat: 31.5, lng: 74.3 })).toBe(false);
  });

  it("does not intercept when media is attached alongside a location", () => {
    // The pin is the message; transcribing an attachment would fight it.
    expect(isBareAttachment(photo, "", { lat: 31.5, lng: 74.3 })).toBe(false);
    expect(takesTranscriptionPath(voiceNote, "", { lat: 31.5, lng: 74.3 })).toBe(false);
  });

  it("treats whitespace-only text as no text", () => {
    expect(takesTranscriptionPath(voiceNote, "   \n ", null)).toBe(true);
  });
});

describe("isSupportedAudio", () => {
  it("accepts the WhatsApp voice-note type, codec parameter and all", () => {
    expect(isSupportedAudio("audio/ogg; codecs=opus")).toBe(true);
    expect(isSupportedAudio("audio/ogg")).toBe(true);
  });

  it("accepts the other formats Twilio may hand over", () => {
    for (const t of ["audio/mpeg", "audio/mp4", "audio/amr", "audio/aac", "audio/wav"]) {
      expect(isSupportedAudio(t)).toBe(true);
    }
  });

  it("is case- and whitespace-insensitive", () => {
    expect(isSupportedAudio("  AUDIO/OGG; codecs=opus  ")).toBe(true);
  });

  it("rejects non-audio and missing types", () => {
    expect(isSupportedAudio("image/jpeg")).toBe(false);
    expect(isSupportedAudio("application/pdf")).toBe(false);
    expect(isSupportedAudio(null)).toBe(false);
    expect(isSupportedAudio(undefined)).toBe(false);
    expect(isSupportedAudio("")).toBe(false);
  });
});

describe("fallback copy", () => {
  it("apologises for the specific voice note, not the capability", () => {
    // The old wording ("I can't listen to voice notes yet") is now wrong — it
    // would deny a feature that exists whenever one transcription happens to
    // fail.
    const audio = unsupportedMediaReply("audio/ogg; codecs=opus");
    expect(audio).not.toContain("can't listen to voice notes yet");
    expect(audio).toContain("couldn't make out");
    expect(audio).toContain("samajh nahi aaya"); // Roman Urdu half
  });

  it("still says attachments are unreadable, because they are", () => {
    const image = unsupportedMediaReply("image/jpeg");
    expect(image).toContain("attachments");
    expect(image).not.toContain("voice note");
  });

  it("falls back to the generic wording when Twilio sends no content type", () => {
    expect(unsupportedMediaReply(null)).toContain("attachments");
  });
});
