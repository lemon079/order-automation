'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { getUserOrganizations, type Organization, type OrganizationMember } from '@/app/actions/organizations';
import { ROUTES } from '@/lib/constants';

interface OrganizationContextValue {
    orgs: OrganizationMember[];
    activeOrg: Organization | null;
    userRole: 'owner' | 'admin' | 'member' | null;
    isLoading: boolean;
    switchOrg: (orgId: string) => void;
}

const OrganizationContext = createContext<OrganizationContextValue>({
    orgs: [],
    activeOrg: null,
    userRole: null,
    isLoading: true,
    switchOrg: () => { },
});

const STORAGE_KEY = 'activeOrgId';

export function OrganizationProvider({ children }: { children: ReactNode }) {
    const router = useRouter();
    const [orgs, setOrgs] = useState<OrganizationMember[]>([]);
    const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        (async () => {
            const members = await getUserOrganizations();
            setOrgs(members);

            if (members.length === 0) {
                // No org → send to onboarding
                router.replace('/onboarding');
                return;
            }

            // Restore last active org from localStorage
            const stored = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
            const valid = stored && members.some(m => m.organization_id === stored);
            const chosen = valid ? stored : members[0].organization_id;

            setActiveOrgId(chosen);
            if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, chosen);
            setIsLoading(false);
        })();
    }, [router]);

    const switchOrg = (orgId: string) => {
        setActiveOrgId(orgId);
        if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, orgId);
        router.refresh();
    };

    const activeMember = orgs.find(m => m.organization_id === activeOrgId) ?? null;
    const activeOrg = activeMember?.organizations ?? null;
    const userRole = activeMember?.role ?? null;

    return (
        <OrganizationContext.Provider value={{ orgs, activeOrg, userRole, isLoading, switchOrg }}>
            {children}
        </OrganizationContext.Provider>
    );
}

export function useOrganization() {
    return useContext(OrganizationContext);
}
