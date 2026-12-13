// Server and middleware utilities (createServerClient, updateSession) are NOT
// re-exported here because they depend on `next/headers` / `next/server`.
// Import them directly from `@repo/shared/supabase/server` or
// `@repo/shared/supabase/middleware`.
export { createClient as createBrowserClient } from "./client";
