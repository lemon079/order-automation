import { isSupportedAudio } from "@/lib/agent/transcribe";

/**
 * A native WhatsApp "share location" message, as Twilio delivers it: precise
 * lat/lng with no NLP parsing needed. Absent for ordinary text messages.
 */
export interface LocationShare {
  lat: number;
  lng: number;
  label: string | null;
}

/**
 * An attachment (voice note, photo, etc.) as Twilio delivers it. WhatsApp voice
 * notes arrive as `audio/ogg; codecs=opus` with an empty Body; a photo may
 * carry a caption in Body.
 */
export interface InboundMedia {
  count: number;
  contentType: string | null;
  /** Twilio-hosted URL for the first attachment. Requires Basic auth to fetch. */
  url: string | null;
}

/**
 * The delivery address text to record for a shared pin. Uses the place name
 * when WhatsApp sends one; otherwise falls back to metre-precision coordinates.
 */
export function describePinnedLocation(location: LocationShare): string {
  if (location.label?.trim()) return location.label.trim();
  return `Pinned location · ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
}

/**
 * True when an inbound message contains media with no accompanying text body
 * and no shared location pin.
 */
export function isBareAttachment(
  media: { count: number; contentType: string | null } | null,
  body: string,
  location: unknown | null,
): boolean {
  return Boolean(media && media.count > 0 && !body.trim() && !location);
}

/**
 * True when a bare attachment has a Twilio media URL and a supported audio
 * content type that should be routed through transcription.
 */
export function takesTranscriptionPath(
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

/**
 * Bilingual guidance reply when an inbound attachment cannot be read.
 */
export function unsupportedMediaReply(contentType: string | null): string {
  const isAudio = (contentType ?? "").startsWith("audio");
  return isAudio
    ? "Sorry, I couldn't make out that voice note 🙏 Please try again or type your order.\n\nMaazrat, woh voice note samajh nahi aaya. Dobara bhejein ya apna order likh dein."
    : "Sorry, I can't open attachments yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi attachment nahi khol sakta. Apna order likh kar bhej dein, main foran le leta hoon.";
}

/**
 * Extract plain text from a LangChain message `content` field, which may be a
 * string or an array of structured content blocks.
 */
export function extractMessageText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (typeof part === "string") {
        parts.push(part);
      } else if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof (part as { text: unknown }).text === "string"
      ) {
        parts.push((part as { text: string }).text);
      }
    }
    return parts.join("\n").trim();
  }

  return "";
}
