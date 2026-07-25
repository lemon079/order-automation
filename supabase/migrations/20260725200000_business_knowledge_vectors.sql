-- Phase 2b: semantic (vector) retrieval for business knowledge. Drops in behind
-- the existing retrieveKnowledge() interface — the tool, prompt and Settings UI
-- are unchanged. Embeddings come from Gemini `gemini-embedding-001` at 768 dims
-- (kept ≤ 2000 so an HNSW index is allowed); rows without an embedding simply
-- fall back to keyword search.
create extension if not exists vector;

alter table public.business_knowledge
  add column if not exists embedding vector(768);

create index if not exists business_knowledge_embedding_idx
  on public.business_knowledge using hnsw (embedding vector_cosine_ops);

-- Business-scoped nearest-neighbour search. SECURITY INVOKER (default): the
-- agent calls it with the service role (bypasses RLS); owners never call it.
create or replace function public.match_business_knowledge(
  p_business_id uuid,
  p_query_embedding vector(768),
  p_match_count int default 4
)
returns table (id uuid, title text, content text, similarity float)
language sql stable
as $$
  select id, title, content, 1 - (embedding <=> p_query_embedding) as similarity
  from public.business_knowledge
  where business_id = p_business_id and embedding is not null
  order by embedding <=> p_query_embedding
  limit p_match_count
$$;

grant execute on function public.match_business_knowledge(uuid, vector, int)
  to service_role, authenticated;
