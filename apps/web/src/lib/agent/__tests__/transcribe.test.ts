import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as transcribeModule from "../transcribe";

const SID = "AC_TEST_ACCOUNT_SID_FIXTURE";

describe("validateTwilioMediaUrl", () => {
  it("accepts a valid https api.twilio.com message media URL for the matching AccountSid", () => {
    const valid = `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM123/Media/ME456`;
    const parsed = transcribeModule.validateTwilioMediaUrl(valid, SID);
    expect(parsed?.href).toBe(valid);
  });

  it("rejects http, non-api.twilio.com hosts, ports, credentials, wrong AccountSid, and traversal", () => {
    const badUrls = [
      `http://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`,
      `https://evil.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`,
      `https://api.twilio.com.attacker.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`,
      `https://api.twilio.com:8443/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`,
      `https://user:pass@api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`,
      `https://api.twilio.com/2010-04-01/Accounts/ACOTHER/Messages/MM1/Media/ME1`,
      `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/../../Other`,
      `https://api.twilio.com/2010-04-01/Accounts/${SID}/Calls/CA123`,
      "not-a-url",
    ];
    for (const u of badUrls) {
      expect(
        transcribeModule.validateTwilioMediaUrl(u, SID),
        `expected rejection for ${u}`,
      ).toBeNull();
    }
  });
});

describe("filterTranscript", () => {
  it("allows short valid confirmations and quantities while rejecting noise/placeholders", () => {
    const fn = (transcribeModule as Record<string, unknown>).filterTranscript as
      | ((raw: string) => string | null)
      | undefined;
    expect(fn).toBeTypeOf("function");

    for (const ok of ["yes", "no", "ji", "han", "ok", "ek", "do", "jee", "nah", "2", "12", "Ji!", "OK."]) {
      expect(fn!(ok), `expected "${ok}" to pass`).toBe(ok);
    }

    for (const bad of ["", "   ", "[NO_SPEECH]", "something [NO_SPEECH]", "undefined", "null", "n/a", ".", "-", "a", "um"]) {
      expect(fn!(bad), `expected "${bad}" to be rejected`).toBeNull();
    }

    expect(fn!("  do panadol chahiye  ")).toBe("do panadol chahiye");
  });
});

describe("transcribeTwilioAudio network hardening", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GOOGLE_API_KEY = "test-gemini-key";
    process.env.TWILIO_ACCOUNT_SID = SID;
    process.env.TWILIO_AUTH_TOKEN = "test-twilio-token";
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("uses redirect:manual, strips Basic Auth on redirect, validates audio content-type, and sends x-goog-api-key header", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const mediaUrl = `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`;
    const cdnUrl = "https://media.twiliocdn.com/AC123/ME1?sig=abc";

    fetchMock
      .mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: cdnUrl } }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "audio/ogg; codecs=opus" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "ji" }] } }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    globalThis.fetch = fetchMock;

    const transcript = await transcribeModule.transcribeTwilioAudio(mediaUrl, "audio/ogg");
    expect(transcript).toBe("ji");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // 1. Initial Twilio fetch: manual redirect + Basic auth
    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(String(firstUrl)).toBe(mediaUrl);
    expect(firstInit?.redirect).toBe("manual");
    const firstHeaders = new Headers(firstInit?.headers);
    expect(firstHeaders.get("authorization")).toMatch(/^Basic /);

    // 2. Redirect CDN fetch: NO Authorization header
    const [secondUrl, secondInit] = fetchMock.mock.calls[1];
    expect(String(secondUrl)).toBe(cdnUrl);
    const secondHeaders = new Headers(secondInit?.headers);
    expect(secondHeaders.get("authorization")).toBeNull();

    // 3. Gemini call: x-goog-api-key header, NO ?key= query param, default gemini-2.5-flash
    const [geminiUrl, geminiInit] = fetchMock.mock.calls[2];
    expect(String(geminiUrl)).not.toContain("key=");
    expect(String(geminiUrl)).toContain("gemini-2.5-flash");
    const geminiHeaders = new Headers(geminiInit?.headers);
    expect(geminiHeaders.get("x-goog-api-key")).toBe("test-gemini-key");
  });

  it("rejects redirects to non-https or untrusted hosts", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://attacker.example.com/payload.ogg" },
      }),
    );
    globalThis.fetch = fetchMock;

    const mediaUrl = `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`;
    expect(await transcribeModule.transcribeTwilioAudio(mediaUrl, "audio/ogg")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects non-audio response Content-Type from download", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("<html>error</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    globalThis.fetch = fetchMock;

    const mediaUrl = `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`;
    expect(await transcribeModule.transcribeTwilioAudio(mediaUrl, "audio/ogg")).toBeNull();
  });

  it("aborts streaming download when body exceeds MAX_AUDIO_BYTES without Content-Length", async () => {
    let chunksPushed = 0;
    const hugeStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPushed++;
        // Push 2 MB chunks; 8 MB limit should abort by chunk 5
        controller.enqueue(new Uint8Array(2 * 1024 * 1024));
        if (chunksPushed >= 10) controller.close();
      },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(hugeStream, {
        status: 200,
        headers: { "content-type": "audio/ogg" },
      }),
    );
    globalThis.fetch = fetchMock;

    const mediaUrl = `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages/MM1/Media/ME1`;
    expect(await transcribeModule.transcribeTwilioAudio(mediaUrl, "audio/ogg")).toBeNull();
    expect(chunksPushed).toBeLessThan(10);
  });
});
