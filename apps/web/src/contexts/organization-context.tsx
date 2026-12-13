'use client';

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import { useRouter, useParams, usePathname } from 'next/navigation';
import {
    getUserOrganizations,
    type Organization,
    type OrganizationMember,
} from '@/app/actions/organizations';
import { LAST_ACTIVE_BUSINESS_COOKIE } from '@/lib/constants';

interface OrganizationContextValue {
    orgs: OrganizationMember[];
    activeOrg: Organization | null;
    activeBusinessId: string | null;
    isLoading: boolean;
    switchOrg: (orgId: string, businessId?: string) => void;
    refreshOrganizations: () => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextValue>({
    orgs: [],
    activeOrg: null,
    activeBusinessId: null,
    isLoading: true,
    switchOrg: () => {},
    refreshOrganizations: async () => {},
});

function persistActiveSelection(orgId: string, businessId?: string | null) {
    if (typeof window === 'undefined') return;
    localStorage.setItem('lastActiveOrg', orgId);
    document.cookie = `lastActiveOrg=${orgId}; path=/; max-age=31536000; SameSite=Lax`;
    if (businessId) {
        localStorage.setItem(LAST_ACTIVE_BUSINESS_COOKIE, businessId);
        document.cookie = `${LAST_ACTIVE_BUSINESS_COOKIE}=${businessId}; path=/; max-age=31536000; SameSite=Lax`;
    }
}

export function OrganizationProvider({
    children,
    initialOrgs,
}: {
    children: ReactNode;
    initialOrgs?: OrganizationMember[];
}) {
    const router = useRouter();
    const params = useParams();
    const pathname = usePathname();
    const pathnameRef = useRef(pathname);

    useEffect(() => {
        pathnameRef.current = pathname;
    }, [pathname]);

    const [orgs, setOrgs] = useState<OrganizationMember[]>(initialOrgs ?? []);
    const [prevInitialOrgs, setPrevInitialOrgs] = useState<OrganizationMember[] | undefined>(initialOrgs);
    const [isLoading, setIsLoading] = useState(initialOrgs === undefined);

    if (initialOrgs !== prevInitialOrgs) {
        setPrevInitialOrgs(initialOrgs);
        if (initialOrgs !== undefined) {
            setOrgs(initialOrgs);
            setIsLoading(false);
        }
    }

    const activeOrgId = params?.orgId as string | undefined;
    const activeBusinessId = params?.businessId as string | undefined;

    useEffect(() => {
        if (initialOrgs !== undefined) return;

        let cancelled = false;
        (async () => {
            try {
                const members = await getUserOrganizations();
                if (!cancelled) setOrgs(members);
            } catch (err) {
                console.error('Failed to load organizations:', err);
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [initialOrgs]);

    useEffect(() => {
        if (isLoading) return;

        if (orgs.length === 0) {
            router.replace('/onboarding');
            return;
        }

        if (!activeOrgId) {
            const storedOrg =
                typeof window !== 'undefined' ? localStorage.getItem('lastActiveOrg') : null;
            const storedBusiness =
                typeof window !== 'undefined'
                    ? localStorage.getItem(LAST_ACTIVE_BUSINESS_COOKIE)
                    : null;
            const validMember = storedOrg
                ? orgs.find((m) => m.organization_id === storedOrg)
                : undefined;
            const chosenMember = validMember ?? orgs[0];
            const businesses = chosenMember.organizations.businesses ?? [];
            const chosenBusiness =
                (storedBusiness && businesses.find((b) => b.id === storedBusiness)) ||
                businesses[0] ||
                null;

            if (!chosenBusiness) {
                router.replace('/onboarding');
                return;
            }

            persistActiveSelection(chosenMember.organization_id, chosenBusiness.id);
            router.replace(`/org/${chosenMember.organization_id}/business/${chosenBusiness.id}/dashboard`);
            return;
        }

        const matchedMember = orgs.find((m) => m.organization_id === activeOrgId);
        if (!matchedMember) {
            const firstValid = orgs[0];
            const firstBusiness = firstValid.organizations.businesses?.[0] ?? null;
            if (firstBusiness) {
                router.replace(`/org/${firstValid.organization_id}/business/${firstBusiness.id}/dashboard`);
            } else {
                router.replace('/onboarding');
            }
            return;
        }

        const businesses = matchedMember.organizations.businesses ?? [];
        const matchedBusiness = activeBusinessId
            ? businesses.find((b) => b.id === activeBusinessId)
            : undefined;

        persistActiveSelection(activeOrgId, matchedBusiness?.id ?? null);
    }, [orgs, isLoading, activeOrgId, activeBusinessId, router]);

    const refreshOrganizations = useCallback(async () => {
        try {
            const members = await getUserOrganizations();
            setOrgs(members);
        } catch (err) {
            console.error('Failed to refresh organizations:', err);
        }
    }, []);

    const switchOrg = useCallback(
        (orgId: string, targetBusinessId?: string) => {
            const chosenMember = orgs.find((m) => m.organization_id === orgId);
            const businesses = chosenMember?.organizations.businesses ?? [];
            const chosenBusiness =
                (targetBusinessId && businesses.find((b) => b.id === targetBusinessId)) ||
                businesses[0] ||
                null;

            if (!chosenMember || !chosenBusiness) {
                router.push('/onboarding');
                return;
            }

            persistActiveSelection(orgId, chosenBusiness.id);

            const currentPathname = pathnameRef.current;
            if (activeOrgId && activeBusinessId && currentPathname) {
                const newPath = currentPathname
                    .replace(`/org/${activeOrgId}`, `/org/${orgId}`)
                    .replace(`/business/${activeBusinessId}`, `/business/${chosenBusiness.id}`);
                router.push(newPath);
            } else {
                router.push(`/org/${orgId}/business/${chosenBusiness.id}/dashboard`);
            }
            router.refresh();
        },
        [orgs, activeOrgId, activeBusinessId, router],
    );

    const activeOrg = useMemo(
        () => orgs.find((m) => m.organization_id === activeOrgId)?.organizations ?? null,
        [orgs, activeOrgId],
    );

    const contextValue = useMemo<OrganizationContextValue>(
        () => ({
            orgs,
            activeOrg,
            activeBusinessId: activeBusinessId || null,
            isLoading,
            switchOrg,
            refreshOrganizations,
        }),
        [orgs, activeOrg, activeBusinessId, isLoading, switchOrg, refreshOrganizations],
    );

    return (
        <OrganizationContext.Provider value={contextValue}>
            {children}
        </OrganizationContext.Provider>
    );
}

export function useOrganization() {
    return useContext(OrganizationContext);
}
