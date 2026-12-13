import { getGeminiModelId } from "./llm";

const SUPPORTED_AUDIO = [
  "audio/ogg",
  "audio/opus",
  "audio/mpeg",
  "audio/mp4",
  "audio/amr",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
];

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15_000;
const TRANSCRIBE_TIMEOUT_MS = 45_000;
const MIN_TRANSCRIPT_CHARS = 4;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const PLACEHOLDER_TRANSCRIPT_RE = /^(undefined|null|n\/a|\.|-)$/i;
const SHORT_VALID_TRANSCRIPT_RE = /^(yes|no|ji|han|haan|ok|ek|aik|do|jee|nah|nahi|\d+)$/i;

export function isSupportedAudio(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const base = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return SUPPORTED_AUDIO.includes(base);
}

/**
 * Pin Twilio media URLs strictly to https://api.twilio.com for the configured
 * AccountSid under /Messages/ so untrusted webhook values cannot trigger SSRF
 * or exfiltrate Basic auth credentials.
 */
export function validateTwilioMediaUrl(url: string, accountSid: string): URL | null {
  if (!url || !accountSid || url.includes("..")) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname !== "api.twilio.com") return null;
  if (parsed.port !== "") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (parsed.pathname.includes("..")) return null;
  if (!parsed.pathname.startsWith(`/2010-04-01/Accounts/${accountSid}/Messages/`)) {
    return null;
  }

  return parsed;
}

function validateRedirectUrl(location: string, base: URL): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(location, base);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.port !== "") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;

  const host = parsed.hostname.toLowerCase();
  const isTrustedHost =
    /(^|\.)twiliocdn\.com$/.test(host) ||
    /(^|\.)twilio\.com$/.test(host) ||
    /^s3(-external-1)?\.amazonaws\.com$/.test(host);

  return isTrustedHost ? parsed : null;
}

async function readBoundedBytes(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return null;
  }

  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength > 0 && buf.byteLength <= maxBytes ? buf : null;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) return null;

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function downloadTwilioMedia(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) {
    console.error("[transcribe] TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not set");
    return null;
  }

  const parsed = validateTwilioMediaUrl(url, sid);
  if (!parsed) {
    console.error("[transcribe] refusing invalid or non-Twilio media URL");
    return null;
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");

  try {
    let res = await fetch(parsed.toString(), {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      redirect: "manual",
    });

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get("location");
      if (!location) {
        console.error("[transcribe] redirect missing Location header");
        return null;
      }
      const redirectUrl = validateRedirectUrl(location, parsed);
      if (!redirectUrl) {
        console.error("[transcribe] refusing untrusted redirect target");
        return null;
      }

      // Single redirect hop with no Authorization header.
      res = await fetch(redirectUrl.toString(), {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        redirect: "manual",
      });
    }

    if (!res.ok) {
      console.error(`[transcribe] media download HTTP ${res.status}`);
      return null;
    }

    const responseContentType = res.headers.get("content-type");
    if (!isSupportedAudio(responseContentType)) {
      console.warn(`[transcribe] unsupported downloaded content-type: ${responseContentType}`);
      return null;
    }

    const bytes = await readBoundedBytes(res, MAX_AUDIO_BYTES);
    if (!bytes) {
      console.warn("[transcribe] audio size out of range");
      return null;
    }

    return {
      bytes,
      contentType: responseContentType?.split(";")[0]?.trim() ?? "audio/ogg",
    };
  } catch (e) {
    console.error(
      "[transcribe] media download failed:",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}

const TRANSCRIBE_PROMPT = `You are a speech-to-text transcriber. Transcribe ONLY what is actually audible.

CRITICAL: If the audio is silent, noise-only, or contains no intelligible speech, output exactly [NO_SPEECH] and nothing else. Never invent words. Never guess. An empty or unclear recording MUST return [NO_SPEECH] — inventing plausible content is a serious error.

Otherwise:
- Urdu or mixed Urdu/English speech: write it in ROMAN URDU using Latin letters only, never Urdu script.
- English speech: write plain English.
- Preserve quantities, numbers, names and addresses exactly as spoken.
- Output the transcription only — do not answer, summarise, translate, or comment.`;

/**
 * Filter raw STT output to discard silence sentinels, model placeholders, and
 * tiny noise fragments while keeping valid short confirmations and quantities.
 */
export function filterTranscript(raw: string): string | null {
  const clean = raw.trim();
  if (!clean || clean.includes("[NO_SPEECH]")) {
    return null;
  }
  if (PLACEHOLDER_TRANSCRIPT_RE.test(clean)) {
    return null;
  }
  const stripped = clean.replace(/^[.,!?;:\s]+|[.,!?;:\s]+$/g, "");
  if (SHORT_VALID_TRANSCRIPT_RE.test(stripped)) {
    return clean;
  }
  if (clean.length < MIN_TRANSCRIPT_CHARS) {
    return null;
  }
  return clean;
}

function extractGeminiTranscript(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("candidates" in body)) {
    return null;
  }
  const candidates = body.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const first = candidates[0];
  if (typeof first !== "object" || first === null || !("content" in first)) {
    return null;
  }
  const content = first.content;
  if (typeof content !== "object" || content === null || !("parts" in content)) {
    return null;
  }
  const parts = content.parts;
  if (!Array.isArray(parts)) return null;

  return parts
    .map((p) =>
      typeof p === "object" && p !== null && "text" in p && typeof p.text === "string"
        ? p.text
        : "",
    )
    .join("");
}

/**
 * Transcribe one Twilio-hosted audio message.
 * Returns null on any failure so callers fall back to asking the customer to type.
 */
export async function transcribeTwilioAudio(
  mediaUrl: string,
  contentType: string | null,
): Promise<string | null> {
  const key = process.env.GOOGLE_API_KEY;
  if (!key) {
    console.error("[transcribe] GOOGLE_API_KEY not set");
    return null;
  }

  if (!isSupportedAudio(contentType)) {
    console.warn(`[transcribe] unsupported audio type: ${contentType}`);
    return null;
  }

  const media = await downloadTwilioMedia(mediaUrl);
  if (!media) return null;

  const model = getGeminiModelId();

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: TRANSCRIBE_PROMPT },
                {
                  inlineData: {
                    mimeType: media.contentType,
                    data: Buffer.from(media.bytes).toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 1024,
          },
        }),
      },
    );

    if (!res.ok) {
      console.error(`[transcribe] Gemini HTTP ${res.status}`);
      return null;
    }

    const body: unknown = await res.json();
    const text = extractGeminiTranscript(body);
    if (text === null) return null;

    return filterTranscript(text);
  } catch (e) {
    console.error(
      "[transcribe] failed:",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}
