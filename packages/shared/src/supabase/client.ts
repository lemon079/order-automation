import { createBrowserClient } from '@supabase/ssr';
import { Database } from '../schemas/database.types';

// One shared instance per browser tab. Callers invoke this during render, so
// returning a fresh client each time made the object identity change on every
// render — any useEffect depending on the client (notably the dashboard's
// Realtime subscription) tore down and rebuilt its channel on every render and
// never settled into a SUBSCRIBED state.
let browserClient: ReturnType<typeof createBrowserClient<Database>> | null = null;

export function createClient() {
    if (!browserClient) {
        browserClient = createBrowserClient<Database>(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        );
    }
    return browserClient;
}
