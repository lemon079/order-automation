import { createClient } from "@supabase/supabase-js";

/**
 * Creates and returns a Supabase client with admin privileges (bypassing RLS).
 * Requires SUPABASE_SERVICE_KEY (or SUPABASE_SERVICE_ROLE_KEY) and SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) to be set.
 */
export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase URL or Service Key environment variables are missing."
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
    },
  });
}
