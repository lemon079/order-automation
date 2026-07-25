"use server";

import { createClient } from "@repo/shared/supabase/server";
import { requireOrgMembership } from "@/lib/auth/org-access";
import { embedText, toVectorLiteral } from "@/lib/embeddings";

export interface KnowledgeItem {
  id: string;
  title: string | null;
  content: string;
  updated_at: string;
}

/** Resolve a business the caller is verified to belong to (mirrors settings.ts). */
async function requireBusiness(orgId: string, businessId: string) {
  const access = await requireOrgMembership(orgId);
  if (!access.authorized) {
    throw new Error(access.reason === "unauthenticated" ? "Unauthorized" : "Forbidden");
  }
  const { data: business } = await access.supabase
    .from("businesses")
    .select("id")
    .eq("id", businessId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!business) throw new Error("Business not found");
  return { supabase: access.supabase, businessId: business.id };
}

/** List a business's knowledge items (RLS-scoped, newest first). */
export async function getBusinessKnowledge(
  orgId: string,
  businessId: string
): Promise<KnowledgeItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_knowledge")
    .select("id, title, content, updated_at")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Error fetching business knowledge:", error.message);
    return [];
  }
  return (data as KnowledgeItem[]) ?? [];
}

/**
 * Create or update one knowledge item (one row = one retrievable chunk).
 *
 * This is the ingestion hook: Phase 2b (vector RAG) will compute + store an
 * embedding here on write. The retriever and the agent stay untouched.
 */
export async function upsertBusinessKnowledge(
  orgId: string,
  businessId: string,
  item: { id?: string; title: string; content: string }
): Promise<{ ok: boolean; message?: string }> {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  const title = item.title.trim() || null;
  const content = item.content.trim();
  if (!content) return { ok: false, message: "Knowledge content can't be empty." };

  // Embed for semantic retrieval (Phase 2b). Best-effort: if it fails we simply
  // don't set the column and the agent falls back to keyword search. Only
  // include the field when we have a value so an update never wipes an existing
  // embedding.
  const emb = await embedText([title, content].filter(Boolean).join(" — "), "RETRIEVAL_DOCUMENT");
  const embeddingField = emb ? { embedding: toVectorLiteral(emb) } : {};

  if (item.id) {
    const { error } = await supabase
      .from("business_knowledge")
      .update({ title, content, ...embeddingField, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("business_id", id);
    if (error) return { ok: false, message: "Failed to update the knowledge item." };
  } else {
    const { error } = await supabase
      .from("business_knowledge")
      .insert({ business_id: id, title, content, ...embeddingField });
    if (error) return { ok: false, message: "Failed to add the knowledge item." };
  }
  return { ok: true };
}

/** Delete one knowledge item. */
export async function deleteBusinessKnowledge(
  orgId: string,
  businessId: string,
  itemId: string
): Promise<{ ok: boolean; message?: string }> {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);
  const { error } = await supabase
    .from("business_knowledge")
    .delete()
    .eq("id", itemId)
    .eq("business_id", id);
  if (error) return { ok: false, message: "Failed to delete the knowledge item." };
  return { ok: true };
}
