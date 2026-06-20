import { createClient } from '@repo/shared/supabase/server';
import DashboardClient from './dashboard-client';

export default async function DashboardPage({ params }: { params: Promise<{ orgId: string }> }) {
    const { orgId } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    return (
        <DashboardClient orgId={orgId} userEmail={user?.email || ''} />
    );
}
