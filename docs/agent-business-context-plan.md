# Agent Business Context — Implementation Plan (Phase 1 + 2a)

_Status: proposed. Phase 2b (vector RAG) intentionally deferred._

## Goal
Three independent layers, each with one responsibility:
- **Business Profile** — structured facts (numbers, hours, payment). Source of truth = `businesses` table. Always loaded fresh, never persisted in conversation state.
- **Business Knowledge** — natural-language docs (FAQs, policies, refunds). Retrieved on demand. Retriever is swappable (keyword now → vectors in 2b) behind one interface.
- **Conversation Memory** — per-thread checkpoint only. No business data.

## Current state (starting point)
- `initializeContext` ([nodes.ts]) fetches business data each turn and writes it into the **persisted** `business_context` / `context_business_id` channels ([state.ts]).
- `agentProcessor` reads `state.business_context` to build the prompt.
- `fetch_business_context` tool ([tools.ts]) is the DB read.
- Correctness is already fine (read-fresh). Phase 1 is a **refactor** to remove business data from persisted state and centralize loading.

---

## Phase 1 — Business Profile layer

### New: `apps/web/src/lib/agent/business-context.ts`
The single loader ("Business Context Loader"). Nothing else reads business data directly.
```ts
export interface BusinessProfile {
  name: string; type: string; tone: string;
  jazzcash_available: boolean;
  support_phones: string[]; support_whatsapp_enabled: boolean;
  address: string | null; phone: string | null;
  // add new fields here only — no agent/state changes needed
}
export async function loadBusinessProfile(businessId: string): Promise<BusinessProfile | null>
```
- Uses the service-role client (moved out of `tools.ts`, or a shared `getServiceClient()`).
- Same select currently in `fetchBusinessContextTool` + the tone derivation. This is the **only** place these columns are read for the agent.

### Changed files
| File | Change |
|---|---|
| `agent/state.ts` | **Remove** `business_context` and `context_business_id` channels + the `BusinessContext` interface (moves to business-context.ts as `BusinessProfile`). State no longer carries business data. |
| `agent/nodes.ts` | **Remove** `initializeContext` (its only job was loading context). In `agentProcessor`: `const profile = await loadBusinessProfile(state.business_id)` then `buildSystemPrompt(profile, state.stage, state.business_id)`. Profile is now per-invocation and never checkpointed. |
| `agent/graph.ts` | Drop the `initContext` node + edge → `START → agent`. |
| `agent/prompts.ts` | `buildSystemPrompt(profile: BusinessProfile \| null, …)` (rename param/type only). |
| `agent/tools.ts` | **Remove** `fetchBusinessContextTool` from `agentTools` (superseded by the loader — profile is always in the prompt, so the LLM never needs to fetch it). |

### Trade-off (accepted)
`agentProcessor` runs each step of the agent↔tools loop, so the profile is loaded a few times per customer message (a couple of extra indexed reads). Negligible, and it guarantees "never stale / never persisted." If ever hot, add a request-scoped memo — **not** a persisted cache.

### Outcome
"Always latest, updates mid-conversation, never in memory" — satisfied structurally, not just by refresh timing.

---

## Phase 2a — Business Knowledge (RAG-ready foundation)

### Migration: `supabase/migrations/<ts>_business_knowledge.sql`
```sql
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
-- Optional keyword rank for 2a; ILIKE also fine at small scale:
create index if not exists business_knowledge_fts_idx
  on public.business_knowledge using gin (to_tsvector('english', coalesce(title,'') || ' ' || content));

alter table public.business_knowledge enable row level security;
-- REMEMBER: RLS needs table grants first (the support_requests lesson).
grant select, insert, update, delete on public.business_knowledge to authenticated;
-- member-scoped policies mirroring support_requests (select/insert/update/delete
-- where business_id ∈ caller's orgs). Agent reads via service role (bypasses RLS).
```
> **2b later, same table:** `create extension vector; alter table … add column embedding vector(768); create index … using hnsw (embedding vector_cosine_ops);` — no data migration, rows already chunked.

Rows are **one chunk each** (one FAQ / policy / section). That single decision is what makes 2b a drop-in.

### Types
Add `business_knowledge` to `packages/shared/src/schemas/database.types.ts` (Row/Insert/Update + relationship).

### New: `apps/web/src/lib/agent/knowledge.ts` (the swappable retriever)
```ts
export interface KnowledgeChunk { id: string; title: string | null; content: string; score: number }
export async function retrieveKnowledge(
  businessId: string, query: string, opts?: { topK?: number }
): Promise<KnowledgeChunk[]>
```
- **2a body:** fetch this business's rows; rank by full-text/`ILIKE` match on `query` (or return all when the corpus is tiny); slice `topK` (default ~4).
- **2b body:** embed `query`, vector-search. **Signature unchanged.**

### Tool: `search_business_knowledge` (in `agent/tools.ts`, add to `agentTools`)
```ts
schema: { business_id: string, query: string }
// calls retrieveKnowledge(business_id, query) → returns formatted chunks (or "no info found")
```
On-demand (agentic RAG): the LLM calls it only when a customer asks something policy/FAQ-shaped.

### Prompt: `agent/prompts.ts`
Add a rule: "For questions about policies, hours, delivery rules, refunds, promotions, or how the business operates, call `search_business_knowledge` with the customer's question **before** answering. Never invent policies; if it returns nothing, say you'll check with the team."

### Owner UI + actions
| File | Purpose |
|---|---|
| `app/actions/knowledge.ts` | `getBusinessKnowledge`, `upsertBusinessKnowledge`, `deleteBusinessKnowledge` — RLS-scoped via the `requireBusiness` pattern from `actions/settings.ts`. `upsert` is the **ingestion hook** where 2b will embed-on-save. |
| `components/settings/knowledge-settings.tsx` | "Business Knowledge" card: list items (title + content), add / edit / delete. Each item = one chunk row. |
| `app/(root)/…/settings/page.tsx` | Render `<KnowledgeSettings orgId businessId />`. |

### Tests
- `scratch/test-knowledge-retriever.mjs` — seed rows, assert `retrieveKnowledge` returns relevant chunks / respects topK.
- `tests/knowledge.spec.ts` (Playwright) — knowledge CRUD in Settings (mirror `drivers.spec.ts`; afterAll cleanup).
- Extend `scratch/verify-agent-context.mjs` — assert the prompt contains the `search_business_knowledge` guidance and Phase-1 profile fields still inject.

---

## Explicitly deferred to Phase 2b
`pgvector` extension, `embedding` column + index, embedding provider choice, embed-on-save, chunking pipeline for uploaded docs, relevance tuning. **None touch the agent, the tool, the schema shape, or the Settings UI** — only the body of `retrieveKnowledge` and one migration.

## Sequencing & verification
1. **Phase 1** (low risk, ~half day): loader + state cleanup + graph edge. Verify: `tsc`, extend `verify-agent-context.mjs`, live agent smoke test (support number still shared; settings change reflected next message).
2. **Phase 2a** (~1 day): migration (+grant!) → types → retriever → tool → prompt line → Settings UI → tests.

Both keep business **rules** in the prompt (must-ask-payment, escalate-when-stuck) and move only business **values/docs** into the layers.
