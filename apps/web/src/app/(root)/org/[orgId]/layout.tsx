import { notFound, redirect } from 'next/navigation';
import { requireOrgMembership } from '@/lib/auth/org-access';
import OrgLayoutClient from './org-layout-client';

export default async function OrgLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ orgId: string }>;
}) {
    const { orgId } = await params;
    const access = await requireOrgMembership(orgId);

    if (!access.authorized) {
        if (access.reason === 'unauthenticated') {
            redirect('/signin');
        }
        notFound();
    }

    return <OrgLayoutClient>{children}</OrgLayoutClient>;
}
