import { z } from "zod";
import { embedText, toVectorLiteral } from "@/lib/embeddings";
import { getServiceSupabase } from "./supabase-service";

export interface KnowledgeChunk {
  id: string;
  title: string | null;
  content: string;
  score: number;
}

const MIN_VECTOR_SIMILARITY = 0.45;
const LEXICAL_ROW_LIMIT = 200;
const RRF_K = 60;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for",
  "from", "has", "have", "how", "i", "if", "in", "is", "it", "me", "my", "of",
  "on", "or", "our", "please", "the", "there", "this", "to", "us", "we", "what",
  "when", "where", "which", "who", "will", "with", "you", "your",
  "aap", "ap", "hai", "hain", "ho", "ka", "ke", "ki", "ko", "kya", "mein",
  "main", "par", "pe", "se", "toh", "ye", "yeh",
]);

const KnowledgeMatchSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  content: z.string(),
  similarity: z.number(),
});

export function tokenizeQuery(query: string): string[] {
  const raw = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(raw)).slice(0, 12);
}

export function scoreLexicalMatch(
  row: { title: string | null; content: string },
  terms: ReadonlyArray<string>,
): number {
  if (terms.length === 0) return 0;

  const titleLower = (row.title ?? "").toLowerCase();
  const contentLower = row.content.toLowerCase();
  const titleTokens = new Set(titleLower.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const contentTokens = new Set(contentLower.split(/[^\p{L}\p{N}]+/u).filter(Boolean));

  let score = 0;
  for (const term of terms) {
    if (titleTokens.has(term)) {
      score += 3;
    } else if (term.length >= 4 && titleLower.includes(term)) {
      score += 1.5;
    }

    if (contentTokens.has(term)) {
      score += 2;
    } else if (term.length >= 4 && contentLower.includes(term)) {
      score += 1;
    }
  }
  return score;
}

export function fuseWithRrf(
  vectorMatches: ReadonlyArray<KnowledgeChunk>,
  lexicalMatches: ReadonlyArray<KnowledgeChunk>,
  topK: number,
): KnowledgeChunk[] {
  const byId = new Map<string, { item: KnowledgeChunk; rrf: number }>();

  const addList = (list: ReadonlyArray<KnowledgeChunk>, weight: number) => {
    for (let rank = 0; rank < list.length; rank++) {
      const item = list[rank]!;
      const contribution = weight / (RRF_K + rank + 1);
      const existing = byId.get(item.id);
      if (existing) {
        existing.rrf += contribution;
      } else {
        byId.set(item.id, { item, rrf: contribution });
      }
    }
  };

  // Vector search gets slightly higher weight for semantic recall while lexical
  // matches rescue exact terms, Roman Urdu words, and unembedded rows.
  addList(vectorMatches, 1.2);
  addList(lexicalMatches, 1.0);

  return Array.from(byId.values())
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, topK)
    .map(({ item, rrf }) => ({
      id: item.id,
      title: item.title,
      content: item.content,
      score: rrf,
    }));
}

async function runVectorSearch(
  businessId: string,
  query: string,
  limit: number,
): Promise<KnowledgeChunk[]> {
  const queryEmbedding = await embedText(query, "RETRIEVAL_QUERY");
  if (!queryEmbedding) return [];

  const supabase = getServiceSupabase();
  const { data: matches, error: rpcError } = await supabase.rpc(
    "match_business_knowledge",
    {
      p_business_id: businessId,
      p_query_embedding: toVectorLiteral(queryEmbedding),
      p_match_count: limit,
      p_min_similarity: MIN_VECTOR_SIMILARITY,
    },
  );

  if (rpcError || !Array.isArray(matches)) return [];

  const parsed = z.array(KnowledgeMatchSchema).safeParse(matches);
  if (!parsed.success) return [];

  return parsed.data.map((m) => ({
    id: m.id,
    title: m.title,
    content: m.content,
    score: m.similarity,
  }));
}

async function runLexicalSearch(
  businessId: string,
  query: string,
  limit: number,
): Promise<KnowledgeChunk[]> {
  const terms = tokenizeQuery(query);
  if (terms.length === 0) return [];

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("business_knowledge")
    .select("id, title, content")
    .eq("business_id", businessId)
    .limit(LEXICAL_ROW_LIMIT);

  if (error || !data || data.length === 0) return [];

  return data
    .map((row) => ({
      id: row.id,
      title: row.title,
      content: row.content,
      score: scoreLexicalMatch(row, terms),
    }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function retrieveKnowledge(
  businessId: string,
  query: string,
  opts: { topK?: number } = {},
): Promise<KnowledgeChunk[]> {
  const topK = Math.max(1, Math.min(opts.topK ?? 4, 10));
  const cleanQuery = query.trim();
  if (!businessId || !cleanQuery) return [];

  const candidateLimit = Math.min(topK * 2, 12);
  const [vectorMatches, lexicalMatches] = await Promise.all([
    runVectorSearch(businessId, cleanQuery, candidateLimit),
    runLexicalSearch(businessId, cleanQuery, candidateLimit),
  ]);

  if (vectorMatches.length === 0 && lexicalMatches.length === 0) {
    return [];
  }

  return fuseWithRrf(vectorMatches, lexicalMatches, topK);
}
