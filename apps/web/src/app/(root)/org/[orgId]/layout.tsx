import { notFound, redirect } from 'next/navigation';
import { requireOrgMembership } from '@/lib/auth/org-access';
import { getUserOrganizations } from '@/app/actions/organizations';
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

    const initialOrgs = await getUserOrganizations();

    return <OrgLayoutClient initialOrgs={initialOrgs}>{children}</OrgLayoutClient>;
}
