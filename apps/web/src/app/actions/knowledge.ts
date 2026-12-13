"use server";

import { requireBusinessAccess } from "@/lib/auth/org-access";
import { embedText, toVectorLiteral } from "@/lib/embeddings";

export interface KnowledgeItem {
  id: string;
  title: string | null;
  content: string;
  updated_at: string;
}

async function requireBusiness(orgId: string, businessId: string) {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) {
    if (access.reason === "unauthenticated") throw new Error("Unauthorized");
    if (access.reason === "business_not_found") throw new Error("Business not found");
    throw new Error("Forbidden");
  }
  return { supabase: access.supabase, businessId: access.businessId };
}

/** List a business's knowledge items (newest first). */
export async function getBusinessKnowledge(
  orgId: string,
  businessId: string,
): Promise<KnowledgeItem[]> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return [];

  const { data, error } = await access.supabase
    .from("business_knowledge")
    .select("id, title, content, updated_at")
    .eq("business_id", access.businessId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Error fetching business knowledge:", error.message);
    return [];
  }
  return (data as KnowledgeItem[]) ?? [];
}

/** Create or update one knowledge item (one row = one retrievable chunk). */
export async function upsertBusinessKnowledge(
  orgId: string,
  businessId: string,
  item: { id?: string; title: string; content: string },
): Promise<{ ok: boolean; message?: string }> {
  const { supabase, businessId: id } = await requireBusiness(orgId, businessId);

  const title = item.title.trim() || null;
  const content = item.content.trim();
  if (!content) return { ok: false, message: "Knowledge content can't be empty." };

  const emb = await embedText(
    [title, content].filter(Boolean).join(" — "),
    "RETRIEVAL_DOCUMENT",
  );
  const embeddingValue = emb ? toVectorLiteral(emb) : null;

  if (item.id) {
    // Always write `embedding` (null on failure) so edits never retain stale vectors.
    const { error } = await supabase
      .from("business_knowledge")
      .update({
        title,
        content,
        embedding: embeddingValue,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id)
      .eq("business_id", id);
    if (error) return { ok: false, message: "Failed to update the knowledge item." };
  } else {
    const { error } = await supabase
      .from("business_knowledge")
      .insert({ business_id: id, title, content, embedding: embeddingValue });
    if (error) return { ok: false, message: "Failed to add the knowledge item." };
  }
  return { ok: true };
}

/** Delete one knowledge item. */
export async function deleteBusinessKnowledge(
  orgId: string,
  businessId: string,
  itemId: string,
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
