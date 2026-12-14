const MODEL = "gemini-embedding-001";
const EMBED_TIMEOUT_MS = 8_000;
const RETRY_DELAY_MS = 300;
export const EMBEDDING_DIMS = 768;
export const MAX_EMBED_CHARS = 8_000;

export type EmbedTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export interface EmbedOptions {
  title?: string | null;
}

/**
 * Normalize a vector to unit L2 length. Gemini's Matryoshka truncated vectors
 * (768 dims from 3072) are not pre-normalized; unit-length normalization keeps
 * cosine similarity well-conditioned and rejects NaN, Infinity, or zero vectors.
 */
export function normalizeL2(values: ReadonlyArray<number>): number[] | null {
  if (values.length !== EMBEDDING_DIMS) return null;

  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) return null;
    sumSq += v * v;
  }

  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return null;

  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = values[i]! / norm;
  }
  return out;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

export async function embedText(
  text: string,
  taskType: EmbedTaskType = "RETRIEVAL_QUERY",
  options: EmbedOptions = {},
): Promise<number[] | null> {
  const key = process.env.GOOGLE_API_KEY?.trim();
  const clean = text.trim().slice(0, MAX_EMBED_CHARS);
  if (!key || !clean) return null;

  const cleanTitle =
    taskType === "RETRIEVAL_DOCUMENT" && options.title
      ? options.title.trim().slice(0, 200)
      : undefined;

  const payload: Record<string, unknown> = {
    content: { parts: [{ text: clean }] },
    taskType,
    outputDimensionality: EMBEDDING_DIMS,
  };
  if (cleanTitle) {
    payload.title = cleanTitle;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        if (attempt === 0 && isRetryableStatus(res.status)) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
          continue;
        }
        console.error("[embed] HTTP", res.status);
        return null;
      }

      const body: unknown = await res.json();
      const rawValues =
        typeof body === "object" &&
        body !== null &&
        "embedding" in body &&
        typeof body.embedding === "object" &&
        body.embedding !== null &&
        "values" in body.embedding
          ? body.embedding.values
          : null;

      if (
        !Array.isArray(rawValues) ||
        !rawValues.every((v): v is number => typeof v === "number")
      ) {
        return null;
      }

      return normalizeL2(rawValues);
    } catch (e) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      console.error("[embed] failed:", e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  return null;
}

export function toVectorLiteral(v: ReadonlyArray<number>): string {
  return `[${v.join(",")}]`;
}
