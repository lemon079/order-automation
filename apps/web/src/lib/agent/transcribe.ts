/**
 * Voice notes → text, so a spoken order is handled exactly like a typed one.
 *
 * The pipeline is deliberately *transcribe-then-text* rather than feeding audio
 * to a multimodal model inside the graph:
 *   - audio never enters the LangGraph checkpoint (those rows are already the
 *     biggest thing in the database, and base64 opus would dwarf them),
 *   - the Ollama provider fallback keeps working — it never sees audio,
 *   - and the transcript is a readable artefact for the dashboard and for
 *     anyone auditing what the customer actually said.
 *
 * Transcription targets **Roman Urdu in Latin script**, not Urdu script. The
 * ordering prompt mirrors the customer's register (see prompts.ts "Language");
 * handing it عربی script would fight that work and produce English replies to
 * Urdu-script input.
 *
 * Every failure path returns null. The caller then falls back to asking the
 * customer to type — a wrong order is far worse than a "please type that".
 */

/** WhatsApp voice notes are `audio/ogg; codecs=opus`. Accept the near neighbours. */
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

/**
 * Inline audio rides in the request body as base64, so it is bounded by the
 * request size limit rather than by anything about speech. 8 MB of opus is
 * several minutes of talking — well past what anyone dictates as an order, and
 * comfortably inside the limit once base64 inflates it by a third.
 */
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

/** Give up rather than hold the webhook's background task open indefinitely. */
const DOWNLOAD_TIMEOUT_MS = 15_000;
const TRANSCRIBE_TIMEOUT_MS = 45_000;

export function isSupportedAudio(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const base = contentType.split(";")[0]!.trim().toLowerCase();
  return SUPPORTED_AUDIO.includes(base);
}

/**
 * Fetch the media Twilio is holding for us.
 *
 * Twilio media URLs are NOT public: they need HTTP Basic auth with the account
 * SID and auth token. That is why this runs server-side only and the URL is
 * never handed to the browser or the model.
 */
async function downloadTwilioMedia(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) {
    console.error("[transcribe] TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not set");
    return null;
  }

  // Only ever fetch from Twilio. The URL arrives on a webhook request, and a
  // forged one would otherwise turn this into a server-side request forgery
  // primitive that also leaks the Basic auth header to the attacker's host.
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    console.error("[transcribe] media url is not a valid URL");
    return null;
  }
  if (parsed.protocol !== "https:" || !/(^|\.)twilio\.com$/.test(parsed.hostname)) {
    console.error(`[transcribe] refusing non-Twilio media host: ${parsed.hostname}`);
    return null;
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");

  try {
    const res = await fetch(parsed.toString(), {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      // Twilio redirects to its storage host, which serves a pre-signed URL and
      // needs no credentials. fetch strips Authorization across an origin change
      // per spec, so following the redirect does not leak the token.
      redirect: "follow",
    });

    if (!res.ok) {
      console.error(`[transcribe] media download HTTP ${res.status}`);
      return null;
    }

    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > MAX_AUDIO_BYTES) {
      console.warn(`[transcribe] audio too large: ${declared} bytes`);
      return null;
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    // Re-check: content-length can be absent or wrong.
    if (buf.byteLength === 0 || buf.byteLength > MAX_AUDIO_BYTES) {
      console.warn(`[transcribe] audio size out of range: ${buf.byteLength} bytes`);
      return null;
    }

    return {
      bytes: buf,
      contentType:
        res.headers.get("content-type")?.split(";")[0]?.trim() ?? "audio/ogg",
    };
  } catch (e) {
    console.error(
      "[transcribe] media download failed:",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}

/**
 * The instruction matters as much as the model here. Without the Roman-Urdu
 * constraint Gemini returns Urdu script for Urdu speech; without the
 * "transcribe, do not answer" framing it occasionally *replies* to the
 * customer's question instead of transcribing it.
 *
 * Note what is NOT in this prompt: a worked example of an order. An earlier
 * version included `"do panadol chahiye"` to demonstrate Roman Urdu, and that
 * example primed the model to invent pharmacy orders out of silence — a test
 * against a 2-second silent file produced "Bhai ek Panadol drop send kar dein
 * H-40 sector H-13/2 Islamabad". The example was doing real damage.
 *
 * Even without it, [NO_SPEECH] is NOT reliable: five runs against silence
 * returned five different fabrications ("Ye lo", "standard method", …) and zero
 * [NO_SPEECH]. Treat this instruction as a best effort, never as a guarantee —
 * the guarantee lives downstream, where the webhook makes the agent read the
 * transcript back and wait for the customer to confirm it.
 */
const TRANSCRIBE_PROMPT = `You are a speech-to-text transcriber. Transcribe ONLY what is actually audible.

CRITICAL: If the audio is silent, noise-only, or contains no intelligible speech, output exactly [NO_SPEECH] and nothing else. Never invent words. Never guess. An empty or unclear recording MUST return [NO_SPEECH] — inventing plausible content is a serious error.

Otherwise:
- Urdu or mixed Urdu/English speech: write it in ROMAN URDU using Latin letters only, never Urdu script.
- English speech: write plain English.
- Preserve quantities, numbers, names and addresses exactly as spoken.
- Output the transcription only — do not answer, summarise, translate, or comment.`;

/**
 * Shortest transcript worth passing on. Fabrications from near-silent audio are
 * consistently a word or two ("Ye lo", "undefined"); a real spoken order is not.
 * This is a cheap filter on the worst cases, not a correctness guarantee.
 */
const MIN_TRANSCRIPT_CHARS = 4;

/**
 * Transcribe one Twilio-hosted audio message.
 *
 * @returns the transcript, or null when anything at all goes wrong — an
 *          unusable transcript must not become a guessed order.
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

  // Same model id as the ordering agent, and overridable for the same reason:
  // Google retires model ids and newer keys are refused older ones.
  const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
            // Transcription is not a creative task; drift here invents products.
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

    const body = await res.json();
    const text: unknown = body?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p?.text ?? "")
      .join("");

    if (typeof text !== "string") return null;

    const clean = text.trim();
    if (!clean || clean.includes("[NO_SPEECH]")) {
      console.log("[transcribe] no intelligible speech");
      return null;
    }

    // "undefined" and "null" show up as literal transcripts when the model has
    // nothing to work with — they are fabrications, not speech.
    if (/^(undefined|null|n\/a|\.|-)$/i.test(clean)) {
      console.log(`[transcribe] discarding placeholder transcript: "${clean}"`);
      return null;
    }

    if (clean.length < MIN_TRANSCRIPT_CHARS) {
      console.log(`[transcribe] discarding too-short transcript: "${clean}"`);
      return null;
    }

    return clean;
  } catch (e) {
    console.error(
      "[transcribe] failed:",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}
