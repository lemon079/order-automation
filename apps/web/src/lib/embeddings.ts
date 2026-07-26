/**
 * Text embeddings via Gemini `gemini-embedding-001`.
 *
 * Kept as a thin REST call so we control the model, the output dimensionality
 * (768 — small enough for a pgvector HNSW index), and the task type. Every path
 * returns null on failure, so callers fall back to keyword search rather than
 * breaking when embeddings are unavailable.
 */

const MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMS = 768;

export type EmbedTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export async function embedText(
  text: string,
  taskType: EmbedTaskType = "RETRIEVAL_QUERY"
): Promise<number[] | null> {
  const key = process.env.GOOGLE_API_KEY;
  const clean = text.trim();
  if (!key || !clean) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text: clean }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMS,
        }),
      }
    );
    if (!res.ok) {
      console.error("[embed] HTTP", res.status);
      return null;
    }
    const body = await res.json();
    const values: unknown = body?.embedding?.values;
    // Cosine distance is scale-invariant, so reduced-dimension vectors need no
    // re-normalisation before storage/search.
    return Array.isArray(values) && values.length === EMBEDDING_DIMS
      ? (values as number[])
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
