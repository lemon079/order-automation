import { notFound } from 'next/navigation';
import { createClient } from '@repo/shared/supabase/server';

export default async function BusinessLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ orgId: string; businessId: string }>;
}) {
    const { orgId, businessId } = await params;

    // Verify that this business belongs to the active organization
    const supabase = await createClient();
    const { data: business } = await supabase
        .from('businesses')
        .select('id')
        .eq('id', businessId)
        .eq('organization_id', orgId)
        .maybeSingle();

    if (!business) {
        notFound();
    }

    return <>{children}</>;
}
