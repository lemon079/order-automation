import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

export const E2E_ORG_NAME = 'E2E Test Organization';

/** Service-role Supabase client for seeding / asserting DB state in tests. */
export function admin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Missing Supabase credentials in .env.local');
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface E2EContext {
  orgId: string;
  businessId: string;
}

/**
 * Resolve the seeded E2E org + its first business. auth.setup.ts guarantees both
 * exist, so this is a plain lookup the admin specs share in `beforeAll`.
 */
export async function getE2EContext(): Promise<E2EContext> {
  const sb = admin();
  const { data: org, error: orgErr } = await sb
    .from('organizations')
    .select('id')
    .eq('name', E2E_ORG_NAME)
    .single();
  if (orgErr || !org) throw new Error(`E2E org not found: ${orgErr?.message}`);

  const { data: biz, error: bizErr } = await sb
    .from('businesses')
    .select('id')
    .eq('organization_id', org.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .single();
  if (bizErr || !biz) throw new Error(`E2E business not found: ${bizErr?.message}`);

  return { orgId: org.id, businessId: biz.id };
}

/** Business-scoped route builders — mirror apps/web/src/lib/constants.ts ROUTES. */
export const routes = {
  businesses: '/businesses',
  dashboard: (o: string, b: string) => `/org/${o}/business/${b}/dashboard`,
  orders: (o: string, b: string) => `/org/${o}/business/${b}/orders`,
  newOrder: (o: string, b: string) => `/org/${o}/business/${b}/orders/new`,
  drafts: (o: string, b: string) => `/org/${o}/business/${b}/drafts`,
  drivers: (o: string, b: string) => `/org/${o}/business/${b}/drivers`,
  products: (o: string, b: string) => `/org/${o}/business/${b}/products`,
  settings: (o: string, b: string) => `/org/${o}/business/${b}/settings`,
  agentTest: (o: string, b: string) => `/org/${o}/business/${b}/agent-test`,
};
