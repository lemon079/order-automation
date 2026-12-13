import { getServiceSupabase } from "./supabase-service";

/**
 * Structured, authoritative business facts loaded fresh per invocation
 * (never persisted in LangGraph checkpoints).
 */
export interface BusinessProfile {
  name: string;
  type: string;
  tone: string;
  /** True only when a JazzCash number is actually configured. */
  jazzcash_available: boolean;
  /** Null whenever `jazzcash_available` is false. */
  jazzcash_number: string | null;
  support_phones: string[];
  support_whatsapp_enabled: boolean;
  address: string | null;
  phone: string | null;
}

const PROFILE_TTL_MS = 5_000;
const MAX_STALE_MS = 60_000;
const MAX_PROFILE_CACHE_ENTRIES = 500;

interface CachedProfile {
  profile: BusinessProfile;
  fetchedAt: number;
  expiresAt: number;
}

const _profileCache = new Map<string, CachedProfile>();

function setCacheEntry(businessId: string, entry: CachedProfile): void {
  if (_profileCache.has(businessId)) {
    _profileCache.delete(businessId);
  } else if (_profileCache.size >= MAX_PROFILE_CACHE_ENTRIES) {
    const oldestKey = _profileCache.keys().next().value;
    if (oldestKey !== undefined) {
      _profileCache.delete(oldestKey);
    }
  }
  _profileCache.set(businessId, entry);
}

export async function loadBusinessProfile(
  businessId: string,
): Promise<BusinessProfile | null> {
  if (!businessId) return null;

  const now = Date.now();
  const cached = _profileCache.get(businessId);
  if (cached && cached.expiresAt > now) {
    return cached.profile;
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("businesses")
    .select(
      "name, business_type, phone, address, jazzcash_number, support_phones, support_whatsapp_enabled",
    )
    .eq("id", businessId)
    .single();

  if (error || !data) {
    // Deleted or missing business: evict immediately rather than serving stale data.
    if (error?.code === "PGRST116") {
      _profileCache.delete(businessId);
      return null;
    }
    // On transient failure, serve cached profile only within MAX_STALE_MS.
    if (cached && now - cached.fetchedAt <= MAX_STALE_MS) {
      return cached.profile;
    }
    _profileCache.delete(businessId);
    return null;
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

  setCacheEntry(businessId, {
    profile,
    fetchedAt: now,
    expiresAt: now + PROFILE_TTL_MS,
  });
  return profile;
}
