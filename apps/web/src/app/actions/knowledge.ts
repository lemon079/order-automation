"use server";

import { requireBusinessAccess } from "@/lib/auth/org-access";
import { embedText, toVectorLiteral } from "@/lib/embeddings";

const MAX_TITLE_CHARS = 200;
const MAX_CONTENT_CHARS = 4_000;
const MAX_KNOWLEDGE_ITEMS = 200;

export interface KnowledgeItem {
  id: string;
  title: string | null;
  content: string;
  updated_at: string;
}

async function requireAdminBusiness(orgId: string, businessId: string) {
  const access = await requireBusinessAccess(orgId, businessId, {
    roles: ["owner", "admin"],
  });
  if (!access.authorized) {
    if (access.reason === "unauthenticated") throw new Error("Unauthorized");
    if (access.reason === "business_not_found") throw new Error("Business not found");
    throw new Error("Forbidden");
  }
  return { supabase: access.supabase, businessId: access.businessId };
}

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

export async function upsertBusinessKnowledge(
  orgId: string,
  businessId: string,
  item: { id?: string; title: string; content: string },
): Promise<{ ok: boolean; indexed?: boolean; message?: string }> {
  const { supabase, businessId: id } = await requireAdminBusiness(orgId, businessId);

  const title = item.title.trim() || null;
  const content = item.content.trim();
  if (!content) return { ok: false, message: "Knowledge content can't be empty." };
  if (title && title.length > MAX_TITLE_CHARS) {
    return { ok: false, message: `Question must be ${MAX_TITLE_CHARS} characters or fewer.` };
  }
  if (content.length > MAX_CONTENT_CHARS) {
    return { ok: false, message: `Answer must be ${MAX_CONTENT_CHARS} characters or fewer.` };
  }

  if (!item.id) {
    const { count } = await supabase
      .from("business_knowledge")
      .select("id", { count: "exact", head: true })
      .eq("business_id", id);
    if ((count ?? 0) >= MAX_KNOWLEDGE_ITEMS) {
      return {
        ok: false,
        message: `You can store up to ${MAX_KNOWLEDGE_ITEMS} knowledge entries per business.`,
      };
    }
  }

  const emb = await embedText(content, "RETRIEVAL_DOCUMENT", { title });
  const embeddingValue = emb ? toVectorLiteral(emb) : null;

  if (item.id) {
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
  return { ok: true, indexed: emb !== null };
}

export async function deleteBusinessKnowledge(
  orgId: string,
  businessId: string,
  itemId: string,
): Promise<{ ok: boolean; message?: string }> {
  const { supabase, businessId: id } = await requireAdminBusiness(orgId, businessId);
  const { error } = await supabase
    .from("business_knowledge")
    .delete()
    .eq("id", itemId)
    .eq("business_id", id);
  if (error) return { ok: false, message: "Failed to delete the knowledge item." };
  return { ok: true };
}
