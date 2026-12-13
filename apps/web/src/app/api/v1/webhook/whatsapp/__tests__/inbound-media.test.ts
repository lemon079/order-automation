import { describe, it, expect } from "vitest";
import { isSupportedAudio } from "@/lib/agent/transcribe";
import {
  extractMessageText,
  isBareAttachment,
  takesTranscriptionPath,
  unsupportedMediaReply,
} from "../helpers";

const MEDIA_URL = "https://api.twilio.com/2010-04-01/Accounts/ACxxx/Messages/MMxxx/Media/MExxx";
const voiceNote = { count: 1, contentType: "audio/ogg; codecs=opus", url: MEDIA_URL };
const photo = { count: 1, contentType: "image/jpeg", url: MEDIA_URL };

describe("inbound media routing", () => {
  it("sends a bare voice note to transcription", () => {
    expect(takesTranscriptionPath(voiceNote, "", null)).toBe(true);
  });

  it("does not try to transcribe a photo", () => {
    expect(takesTranscriptionPath(photo, "", null)).toBe(false);
    expect(isBareAttachment(photo, "", null)).toBe(true);
  });

  it("cannot transcribe when Twilio sent no media URL", () => {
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
    const audio = unsupportedMediaReply("audio/ogg; codecs=opus");
    expect(audio).not.toContain("can't listen to voice notes yet");
    expect(audio).toContain("couldn't make out");
    expect(audio).toContain("samajh nahi aaya");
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

describe("extractMessageText", () => {
  it("returns string content as-is", () => {
    expect(extractMessageText("Order confirmed!")).toBe("Order confirmed!");
  });

  it("extracts text from structured LangChain content blocks", () => {
    expect(
      extractMessageText([
        { type: "text", text: "Line one" },
        { type: "image_url", image_url: { url: "https://example.com/a.png" } },
        { type: "text", text: "Line two" },
      ]),
    ).toBe("Line one\nLine two");
  });

  it("returns empty string for null or unsupported content shapes", () => {
    expect(extractMessageText(null)).toBe("");
    expect(extractMessageText(undefined)).toBe("");
    expect(extractMessageText(42)).toBe("");
  });
});
