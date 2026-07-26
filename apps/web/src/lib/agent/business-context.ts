import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Business Profile — the structured, authoritative business facts the agent
 * needs to converse (name, tone, payment options, support numbers, address).
 *
 * Add new fields here and surface them in prompts.ts. No conversation-state or
 * graph changes are needed: the profile is loaded fresh on every model
 * invocation and is never persisted in the checkpoint.
 */
export interface BusinessProfile {
  name: string;
  type: string;
  tone: string;
  /** True only when a JazzCash number is actually configured. */
  jazzcash_available: boolean;
  /**
   * The actual JazzCash number, so the agent can give it to the customer during
   * the chat instead of making them wait for the driver to read it out. Null
   * whenever `jazzcash_available` is false — the prompt must never invent one.
   */
  jazzcash_number: string | null;
  support_phones: string[];
  support_whatsapp_enabled: boolean;
  address: string | null;
  phone: string | null;
}

// Lazily created service-role client (not at module load, so `next build` can
// import the agent without env vars present).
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

/**
 * Very short-lived in-memory memo. One customer message drives several LLM calls
 * (agent → tool → agent → …), each of which loads the profile; a business also
 * has several customers ordering at once. A ~5s TTL collapses those into a single
 * DB read while staying fresh enough that a Settings change still lands within
 * the window. It is process-local and never persisted in the conversation state.
 */
const PROFILE_TTL_MS = 5_000;
const _profileCache = new Map<string, { profile: BusinessProfile; expiresAt: number }>();

/**
 * The single source of truth for structured business data the agent uses.
 * Nothing else should read these columns for the agent.
 *
 * Called on every model invocation, so an owner's Settings change (a new
 * JazzCash or support number, a renamed business) reaches the customer's next
 * message — at most ~PROFILE_TTL_MS later. No thread restart, nothing to
 * invalidate.
 */
export async function loadBusinessProfile(
  businessId: string
): Promise<BusinessProfile | null> {
  if (!businessId) return null;

  const now = Date.now();
  const cached = _profileCache.get(businessId);
  if (cached && cached.expiresAt > now) {
    return cached.profile;
  }

  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(
      "name, business_type, phone, address, jazzcash_number, support_phones, support_whatsapp_enabled"
    )
    .eq("id", businessId)
    .single();

  if (error || !data) {
    // On a transient failure, serve the last known profile rather than dropping
    // business context mid-conversation; never cache a null.
    return cached?.profile ?? null;
  }

  const bType = (data.business_type || "general").toLowerCase();
  const tone =
    bType === "restaurant"
      ? "casual"
      : bType === "pharmacy"
        ? "professional"
        : "friendly";

  const profile: BusinessProfile = {
    name: data.name,
    type: data.business_type || "general",
    tone,
    jazzcash_available: Boolean(data.jazzcash_number),
    jazzcash_number: data.jazzcash_number || null,
    support_phones: data.support_phones ?? [],
    support_whatsapp_enabled: Boolean(data.support_whatsapp_enabled),
    address: data.address || null,
    phone: data.phone || null,
  };

  _profileCache.set(businessId, { profile, expiresAt: now + PROFILE_TTL_MS });
  return profile;
}
