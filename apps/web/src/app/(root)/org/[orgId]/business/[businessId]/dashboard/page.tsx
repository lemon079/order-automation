import DashboardClient from './dashboard-client';

export default async function DashboardPage({ params }: { params: Promise<{ orgId: string; businessId: string }> }) {
    const { orgId, businessId } = await params;

    return <DashboardClient orgId={orgId} businessId={businessId} />;
}
