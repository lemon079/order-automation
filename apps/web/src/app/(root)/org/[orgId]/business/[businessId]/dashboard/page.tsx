import { createClient } from '@repo/shared/supabase/server';
import DashboardClient from './dashboard-client';

export default async function DashboardPage({ params }: { params: Promise<{ orgId: string; businessId: string }> }) {
    const supabase = await createClient();
    
    const [{ orgId, businessId }, { data: { user } }] = await Promise.all([
        params,
        supabase.auth.getUser()
    ]);

    return (
        <DashboardClient orgId={orgId} businessId={businessId} userEmail={user?.email || ''} />
    );
}
