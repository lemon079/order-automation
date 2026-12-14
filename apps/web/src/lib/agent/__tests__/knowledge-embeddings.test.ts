import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockGetServiceSupabase } = vi.hoisted(() => ({
  mockGetServiceSupabase: vi.fn(),
}));

vi.mock("../supabase-service", () => ({
  getServiceSupabase: () => mockGetServiceSupabase(),
}));

import {
  EMBEDDING_DIMS,
  MAX_EMBED_CHARS,
  embedText,
  normalizeL2,
} from "@/lib/embeddings";
import {
  fuseWithRrf,
  retrieveKnowledge,
  scoreLexicalMatch,
  tokenizeQuery,
} from "../knowledge";

function makeRawVector(val = 3): number[] {
  return Array.from({ length: EMBEDDING_DIMS }, () => val);
}

describe("embeddings.ts", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GOOGLE_API_KEY: "test-gemini-key" };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("unit-normalizes valid 768-dim vectors and rejects invalid/zero vectors", () => {
    const normalized = normalizeL2(makeRawVector(3));
    expect(normalized).not.toBeNull();
    const norm = Math.sqrt(normalized!.reduce((sum, v) => sum + v * v, 0));
    expect(norm).toBeCloseTo(1, 6);

    expect(normalizeL2([1, 2, 3])).toBeNull();
    expect(normalizeL2(makeRawVector(0))).toBeNull();

    const withNaN = makeRawVector(1);
    withNaN[10] = Number.NaN;
    expect(normalizeL2(withNaN)).toBeNull();
  });

  it("sends x-goog-api-key header, native title for documents, truncates long input, and retries once on 503", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ embedding: { values: makeRawVector(2) } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const huge = "a".repeat(MAX_EMBED_CHARS + 500);
    const vec = await embedText(huge, "RETRIEVAL_DOCUMENT", {
      title: "Delivery Hours",
    });

    expect(vec).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain("key=");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-gemini-key");

    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.title).toBe("Delivery Hours");
    expect(sentBody.outputDimensionality).toBe(EMBEDDING_DIMS);
    expect(sentBody.content.parts[0].text.length).toBe(MAX_EMBED_CHARS);
  });
});

describe("hybrid knowledge retrieval", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GOOGLE_API_KEY: "test-gemini-key" };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("strips English and Roman Urdu stop words while preserving domain tokens", () => {
    expect(tokenizeQuery("Kya aap Sunday ko DHA mein delivery karte hain?")).toEqual([
      "sunday",
      "dha",
      "delivery",
      "karte",
    ]);
  });

  it("weights title matches above content matches and ignores short stop substrings", () => {
    const titleHit = scoreLexicalMatch(
      { title: "Sunday delivery", content: "Open 10am to 8pm." },
      ["sunday"],
    );
    const bodyHit = scoreLexicalMatch(
      { title: "Store hours", content: "We deliver on Sunday." },
      ["sunday"],
    );
    expect(titleHit).toBeGreaterThan(bodyHit);
    expect(
      scoreLexicalMatch({ title: "Known items", content: "Card accepted." }, ["no"]),
    ).toBe(0);
  });

  it("fuses vector and lexical hits with RRF so dual matches rank first while unembedded hits survive", () => {
    const fused = fuseWithRrf(
      [
        { id: "v-only", title: "Hours", content: "9am to 11pm", score: 0.72 },
        { id: "both", title: "Sunday delivery", content: "Closed on Sunday", score: 0.68 },
      ],
      [
        { id: "both", title: "Sunday delivery", content: "Closed on Sunday", score: 5 },
        { id: "unembedded", title: "DHA Phase 6", content: "Free delivery in DHA", score: 4 },
      ],
      3,
    );

    expect(fused.map((c) => c.id)).toEqual(["both", "v-only", "unembedded"]);
  });

  it("runs hybrid vector + lexical search and rescues unembedded rows", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ embedding: { values: makeRawVector(1) } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    mockGetServiceSupabase.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [
          { id: "vec-1", title: "Hours", content: "Open 9am to 11pm", similarity: 0.78 },
        ],
        error: null,
      }),
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: [
            { id: "vec-1", title: "Hours", content: "Open 9am to 11pm" },
            { id: "lex-only", title: "DHA Phase 6", content: "Delivery fee is Rs 100 in DHA" },
          ],
          error: null,
        }),
      }),
    });

    const results = await retrieveKnowledge(
      "11111111-1111-4111-8111-111111111111",
      "DHA delivery hours",
      { topK: 4 },
    );

    expect(results.map((r) => r.id)).toContain("vec-1");
    expect(results.map((r) => r.id)).toContain("lex-only");
  });
});
