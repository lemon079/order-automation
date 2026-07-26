-- Business Knowledge — natural-language docs (FAQs, policies, hours, refund rules)
-- the ordering agent can retrieve to answer customer questions. One row per
-- "chunk" so a future vector-RAG upgrade is a drop-in (add an `embedding` column
-- to these same rows; no re-chunking, no data migration).
create table if not exists public.business_knowledge (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text,
  content text not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists business_knowledge_business_idx
  on public.business_knowledge (business_id);

-- Keyword ranking for the Phase 2a retriever. Phase 2b swaps in a vector index
-- on an `embedding` column behind the same retrieveKnowledge() interface.
create index if not exists business_knowledge_fts_idx
  on public.business_knowledge
  using gin (to_tsvector('english', coalesce(title, '') || ' ' || content));

alter table public.business_knowledge enable row level security;

-- RLS needs table grants first (see the support_requests migration). Owners
-- manage their knowledge from Settings (user session); the agent reads via the
-- service role, which bypasses RLS.
grant select, insert, update, delete on public.business_knowledge to authenticated;

-- Members of the owning organization can read + manage their business's rows.
do $$ begin
  create policy bk_select on public.business_knowledge for select using (
    business_id in (select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy bk_insert on public.business_knowledge for insert with check (
    business_id in (select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy bk_update on public.business_knowledge for update using (
    business_id in (select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy bk_delete on public.business_knowledge for delete using (
    business_id in (select b.id from public.businesses b
      join public.organization_members om on om.organization_id = b.organization_id
      where om.user_id = auth.uid()));
exception when duplicate_object then null; end $$;
