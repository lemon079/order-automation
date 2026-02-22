'use client';

import { ReactNode } from 'react';
import { useOrganization } from '@/contexts/organization-context';

type OrgRole = 'owner' | 'admin' | 'member';

interface RoleGateProps {
    /** Roles that are allowed to see the children */
    allowedRoles: OrgRole[];
    /** Content to show when the user has permission */
    children: ReactNode;
    /** Optional fallback to show instead of nothing when access is denied */
    fallback?: ReactNode;
}

/**
 * Wraps children so they only render if the current user's role
 * in the active organization matches one of the allowedRoles.
 *
 * Usage:
 *   <RoleGate allowedRoles={['owner', 'admin']}>
 *     <Button>Approve Draft</Button>
 *   </RoleGate>
 */
export function RoleGate({ allowedRoles, children, fallback = null }: RoleGateProps) {
    const { userRole, isLoading } = useOrganization();

    // While loading we hide the element (safe default)
    if (isLoading) return null;
    if (!userRole || !allowedRoles.includes(userRole)) return <>{fallback}</>;

    return <>{children}</>;
}
