import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { embedText, toVectorLiteral } from "@/lib/embeddings";

/**
 * Business Knowledge retrieval.
 *
 * This is the ONLY seam the agent knows about — its signature never changes.
 * Phase 2b: embed the query and do a pgvector nearest-neighbour search; fall back
 * to Phase 2a keyword overlap when embeddings are unavailable or nothing is
 * indexed yet. The tool, prompt and Settings UI are untouched by either mode.
 */

export interface KnowledgeChunk {
  id: string;
  title: string | null;
  content: string;
  /** Higher = more relevant. Opaque to callers; only ordering matters. */
  score: number;
}

let _supabase: SupabaseClient | null = null;
function getServiceClient(): SupabaseClient {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );
  }
  return _supabase;
}

export async function retrieveKnowledge(
  businessId: string,
  query: string,
  opts: { topK?: number } = {}
): Promise<KnowledgeChunk[]> {
  const topK = opts.topK ?? 4;
  if (!businessId) return [];

  const supabase = getServiceClient();

  // ── Vector search (semantic) ──────────────────────────────────────────────
  const queryEmbedding = await embedText(query, "RETRIEVAL_QUERY");
  if (queryEmbedding) {
    const { data: matches, error: rpcError } = await supabase.rpc(
      "match_business_knowledge",
      {
        p_business_id: businessId,
        p_query_embedding: toVectorLiteral(queryEmbedding),
        p_match_count: topK,
      }
    );
    if (!rpcError && matches && matches.length > 0) {
      type Match = { id: string; title: string | null; content: string; similarity: number };
      return (matches as Match[]).map((m) => ({
        id: m.id,
        title: m.title,
        content: m.content,
        score: m.similarity,
      }));
    }
    // No embedded rows yet (or RPC failed) → fall through to keyword search.
  }

  // ── Keyword fallback (Phase 2a) ───────────────────────────────────────────
  const { data, error } = await supabase
    .from("business_knowledge")
    .select("id, title, content")
    .eq("business_id", businessId);

  if (error || !data || data.length === 0) return [];

  // Score by keyword overlap. Forgiving on messy customer phrasing, and fast on
  // the small per-business corpus (the FTS/vector index is for when this grows).
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);

  const scored: KnowledgeChunk[] = data.map((r) => {
    const hay = `${r.title ?? ""} ${r.content}`.toLowerCase();
    const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
    return { id: r.id, title: r.title, content: r.content, score };
  });

  const matched = scored
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);

  // If keywords miss (synonyms, typos — exactly what vectors will fix later),
  // fall back to the whole small corpus so the model can still find the answer.
  const result = matched.length > 0 ? matched : scored;
  return result.slice(0, topK);
}
