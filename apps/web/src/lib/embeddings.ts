/**
 * Text embeddings via Gemini `gemini-embedding-001` (768 dims for pgvector HNSW).
 * Returns null on failure so callers fall back to keyword search.
 */

const MODEL = "gemini-embedding-001";
const EMBED_TIMEOUT_MS = 8_000;
export const EMBEDDING_DIMS = 768;

export type EmbedTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export async function embedText(
  text: string,
  taskType: EmbedTaskType = "RETRIEVAL_QUERY",
): Promise<number[] | null> {
  const key = process.env.GOOGLE_API_KEY;
  const clean = text.trim();
  if (!key || !clean) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
        body: JSON.stringify({
          content: { parts: [{ text: clean }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMS,
        }),
      },
    );
    if (!res.ok) {
      console.error("[embed] HTTP", res.status);
      return null;
    }
    const body: unknown = await res.json();
    const values =
      typeof body === "object" &&
      body !== null &&
      "embedding" in body &&
      typeof body.embedding === "object" &&
      body.embedding !== null &&
      "values" in body.embedding
        ? body.embedding.values
        : null;

    return Array.isArray(values) &&
      values.length === EMBEDDING_DIMS &&
      values.every((v): v is number => typeof v === "number")
      ? values
      : null;
  } catch (e) {
    console.error("[embed] failed:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Format a JS number[] as a pgvector literal, e.g. "[0.1,0.2,0.3]". */
export function toVectorLiteral(v: number[]): string {
  return `[${v.join(",")}]`;
}
