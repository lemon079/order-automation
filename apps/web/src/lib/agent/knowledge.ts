import { z } from "zod";
import { embedText, toVectorLiteral } from "@/lib/embeddings";
import { getServiceSupabase } from "./supabase-service";

export interface KnowledgeChunk {
  id: string;
  title: string | null;
  content: string;
  /** Higher = more relevant. Opaque to callers; only ordering matters. */
  score: number;
}

const MIN_VECTOR_SIMILARITY = 0.45;
const FALLBACK_ROW_LIMIT = 200;

const KnowledgeMatchSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  content: z.string(),
  similarity: z.number(),
});

export async function retrieveKnowledge(
  businessId: string,
  query: string,
  opts: { topK?: number } = {},
): Promise<KnowledgeChunk[]> {
  const topK = opts.topK ?? 4;
  if (!businessId) return [];

  const supabase = getServiceSupabase();

  // Vector search (semantic)
  const queryEmbedding = await embedText(query, "RETRIEVAL_QUERY");
  if (queryEmbedding) {
    const { data: matches, error: rpcError } = await supabase.rpc(
      "match_business_knowledge",
      {
        p_business_id: businessId,
        p_query_embedding: toVectorLiteral(queryEmbedding),
        p_match_count: topK,
        p_min_similarity: MIN_VECTOR_SIMILARITY,
      },
    );
    if (!rpcError && Array.isArray(matches)) {
      const parsed = z.array(KnowledgeMatchSchema).safeParse(matches);
      if (parsed.success && parsed.data.length > 0) {
        return parsed.data.map((m) => ({
          id: m.id,
          title: m.title,
          content: m.content,
          score: m.similarity,
        }));
      }
    }
  }

  // Keyword fallback
  const terms = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2);

  if (terms.length === 0) return [];

  const { data, error } = await supabase
    .from("business_knowledge")
    .select("id, title, content")
    .eq("business_id", businessId)
    .limit(FALLBACK_ROW_LIMIT);

  if (error || !data || data.length === 0) return [];

  const matched = data
    .map((r) => {
      const hay = `${r.title ?? ""} ${r.content}`.toLowerCase();
      const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
      return { id: r.id, title: r.title, content: r.content, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);

  return matched.slice(0, topK);
}
