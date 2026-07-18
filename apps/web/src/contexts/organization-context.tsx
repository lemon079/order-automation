'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { useRouter, useParams, usePathname } from 'next/navigation';
import { getUserOrganizations, type Organization, type OrganizationMember } from '@/app/actions/organizations';

interface OrganizationContextValue {
    orgs: OrganizationMember[];
    activeOrg: Organization | null;
    activeBusinessId: string | null;
    userRole: 'owner' | 'admin' | 'member' | null;
    isLoading: boolean;
    switchOrg: (orgId: string) => void;
}

const OrganizationContext = createContext<OrganizationContextValue>({
    orgs: [],
    activeOrg: null,
    activeBusinessId: null,
    userRole: null,
    isLoading: true,
    switchOrg: () => { },
});

export function OrganizationProvider({ children }: { children: ReactNode }) {
    const router = useRouter();
    const params = useParams();
    const pathname = usePathname();
    const [orgs, setOrgs] = useState<OrganizationMember[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const activeOrgId = params?.orgId as string | undefined;
    const activeBusinessId = params?.businessId as string | undefined;

    useEffect(() => {
        (async () => {
            const members = await getUserOrganizations();
            setOrgs(members);

            if (members.length === 0) {
                // No org → send to onboarding
                router.replace('/onboarding');
                return;
            }

            // If we are on the /dashboard (or root), but don't have an org in the URL, redirect
            if (!activeOrgId) {
                const stored = typeof window !== 'undefined' ? localStorage.getItem('lastActiveOrg') : null;
                const valid = stored && members.some(m => m.organization_id === stored);
                const chosen = valid ? stored : members[0].organization_id;
                
                const chosenMember = members.find(m => m.organization_id === chosen);
                const businesses = chosenMember?.organizations.businesses;
                const businessId = Array.isArray(businesses) && businesses.length > 0 ? businesses[0].id : null;

                if (!businessId) {
                    router.replace('/onboarding');
                    return;
                }

                // Redirect to the dashboard of the chosen org
                if (typeof window !== 'undefined') {
                    document.cookie = `lastActiveOrg=${chosen}; path=/; max-age=31536000; SameSite=Lax`;
                }
                router.replace(`/org/${chosen}/business/${businessId}/dashboard`);
                return;
            } else {
                if (activeOrgId && activeBusinessId && !pathname.includes('settings')) {
                    const isValidOrg = members.some(m => m.organization_id === activeOrgId);
                    if (!isValidOrg) {
                        const firstValid = members[0];
                        const businesses = firstValid.organizations.businesses;
                        const businessId = Array.isArray(businesses) && businesses.length > 0 ? businesses[0].id : null;
                        if (businessId) {
                            router.replace(`/org/${firstValid.organization_id}/business/${businessId}/dashboard`);
                        } else {
                            router.replace('/onboarding');
                        }
                    }
                }
                if (typeof window !== 'undefined') {
                    localStorage.setItem('lastActiveOrg', activeOrgId);
                    document.cookie = `lastActiveOrg=${activeOrgId}; path=/; max-age=31536000; SameSite=Lax`;
                }
            }

            setIsLoading(false);
        })();
    }, [router, activeOrgId, activeBusinessId, pathname]);

    const switchOrg = (orgId: string) => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('lastActiveOrg', orgId);
            document.cookie = `lastActiveOrg=${orgId}; path=/; max-age=31536000; SameSite=Lax`;
        }

        const chosenMember = orgs.find(m => m.organization_id === orgId);
        const businesses = chosenMember?.organizations.businesses;
        const businessId = Array.isArray(businesses) && businesses.length > 0 ? businesses[0].id : null;

        if (!businessId) {
            router.push('/onboarding');
            return;
        }

        // Swap out the current orgId and businessId in the path for the new ones
        if (activeOrgId && activeBusinessId && pathname) {
            const newPath = pathname
                .replace(`/org/${activeOrgId}`, `/org/${orgId}`)
                .replace(`/business/${activeBusinessId}`, `/business/${businessId}`);
            router.push(newPath);
            router.refresh(); // Ensure server components re-fetch for the new org
        } else {
            router.push(`/org/${orgId}/business/${businessId}/dashboard`);
            router.refresh();
        }
    };

    const activeMember = orgs.find(m => m.organization_id === activeOrgId) ?? null;
    const activeOrg = activeMember?.organizations ?? null;
    const userRole = activeMember?.role ?? null;

    return (
        <OrganizationContext.Provider value={{ orgs, activeOrg, activeBusinessId: activeBusinessId || null, userRole, isLoading, switchOrg }}>
            {children}
        </OrganizationContext.Provider>
    );
}

export function useOrganization() {
    return useContext(OrganizationContext);
}
