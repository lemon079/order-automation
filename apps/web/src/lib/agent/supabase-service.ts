import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@repo/shared";

let _supabase: SupabaseClient<Database> | null = null;

/**
 * Shared lazily-initialized Supabase service-role client for the agent subsystem.
 * Lazily created so build/test imports succeed when env vars are absent.
 */
export function getServiceSupabase(): SupabaseClient<Database> {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_KEY;
    if (!url || !serviceKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_KEY environment variable",
      );
    }
    _supabase = createClient<Database>(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return _supabase;
}
