'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useParams } from 'next/navigation';
import { LogOut, User, ChevronsUpDown, Check, Building2, PlusCircle, Package, PanelLeft, PanelLeftClose } from 'lucide-react';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
    DropdownMenuSeparator, DropdownMenuTrigger,
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarGroupContent,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
    SidebarRail,
    useSidebar,
} from '@repo/ui';
import { createBrowserClient } from '@repo/shared/supabase';
import { useAuth } from '@/contexts/auth-context';
import { ThemeToggle } from '@/components/theme-toggle';
import { getNavItems, getSystemNavItems } from '@/lib/constants';
import { getBusinessSetupStatus } from '@/app/actions/settings';
import { getOpenSupportCount } from '@/app/actions/support';
import { useOrganization } from '@/contexts/organization-context';
import { BusinessLogo } from '@/components/business-logo';
import type { Organization } from '@/app/actions/organizations';
import content from '@/lib/content.json';

const c = content.sidebar;
const app = content.app;

function OrgSwitcher() {
    const { orgs, activeOrg, activeBusinessId, switchOrg } = useOrganization();

    // The dropdown is org-level but the logo lives on the business, so show the
    // business the URL names, falling back to the one switchOrg would open.
    const businessOf = (org: Organization | null, businessId?: string | null) =>
        org?.businesses?.find(b => b.id === businessId) ?? org?.businesses?.[0] ?? null;

    const activeBusiness = businessOf(activeOrg, activeBusinessId);

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                    {activeOrg ? (
                        <BusinessLogo
                            name={activeBusiness?.name ?? activeOrg.name}
                            logoUrl={activeBusiness?.logo_url}
                            className="size-8"
                            textClassName="text-xs"
                        />
                    ) : (
                        <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Building2 className="size-4" />
                        </div>
                    )}
                    <div className="grid flex-1 text-left text-sm leading-tight">
                        <span className="truncate font-semibold">
                            {activeBusiness?.name ?? activeOrg?.name ?? "Select Business"}
                        </span>
                        <span className="truncate text-xs">Business</span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
            </DropdownMenuTrigger>

            <DropdownMenuContent
                className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
                align="start"
                side="bottom"
                sideOffset={4}
            >
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Your businesses
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                {orgs.flatMap((member) => {
                    const org = member.organizations;
                    const businesses = org.businesses ?? [];

                    if (businesses.length === 0) {
                        const isActive = org.id === activeOrg?.id;
                        return (
                            <DropdownMenuItem
                                key={org.id}
                                onClick={() => switchOrg(member.organization_id)}
                                className="gap-2 p-2"
                            >
                                <BusinessLogo
                                    name={org.name}
                                    logoUrl={org.logo_url}
                                    className="size-6"
                                    textClassName="text-[10px]"
                                />
                                <div className="flex flex-col min-w-0 flex-1">
                                    <span className="text-sm truncate">{org.name}</span>
                                    <span className="text-xs text-muted-foreground capitalize">
                                        {member.role}
                                    </span>
                                </div>
                                {isActive && <Check className="ml-auto size-4 text-primary" />}
                            </DropdownMenuItem>
                        );
                    }

                    return businesses.map((business) => {
                        const isActive =
                            org.id === activeOrg?.id && business.id === activeBusinessId;
                        return (
                            <DropdownMenuItem
                                key={`${org.id}:${business.id}`}
                                onClick={() => switchOrg(member.organization_id, business.id)}
                                className="gap-2 p-2"
                            >
                                <BusinessLogo
                                    name={business.name}
                                    logoUrl={business.logo_url}
                                    className="size-6"
                                    textClassName="text-[10px]"
                                />
                                <div className="flex flex-col min-w-0 flex-1">
                                    <span className="text-sm truncate">{business.name}</span>
                                    <span className="text-xs text-muted-foreground capitalize truncate">
                                        {businesses.length > 1 ? `${org.name} · ${member.role}` : member.role}
                                    </span>
                                </div>
                                {isActive && <Check className="ml-auto size-4 text-primary" />}
                            </DropdownMenuItem>
                        );
                    });
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild className="gap-2 p-2">
                    <Link href="/businesses">
                        <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                            <Building2 className="size-4 text-muted-foreground" />
                        </div>
                        <div className="font-medium text-muted-foreground">See all businesses</div>
                    </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="gap-2 p-2">
                    <Link href="/onboarding">
                        <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                            <PlusCircle className="size-4 text-muted-foreground" />
                        </div>
                        <div className="font-medium text-muted-foreground">Create new business</div>
                    </Link>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
    const pathname = usePathname();
    const params = useParams();
    const activeOrgId = params?.orgId as string || '';
    const activeBusinessId = params?.businessId as string || '';
    const { user, logout } = useAuth();
    const { state, toggleSidebar } = useSidebar();

    // Nudge freshly-onboarded owners toward Settings until they've filled in some
    // details. Re-checked on navigation so it clears once they configure anything.
    const [needsSetup, setNeedsSetup] = React.useState(false);
    React.useEffect(() => {
        if (!activeOrgId || !activeBusinessId) return;
        let active = true;
        void (async () => {
            try {
                const status = await getBusinessSetupStatus(activeOrgId, activeBusinessId);
                if (active) setNeedsSetup(status.needsSetup);
            } catch {
                /* leave the nudge off on error */
            }
        })();
        return () => { active = false; };
    }, [activeOrgId, activeBusinessId, pathname]);

    // Open escalations, shown as the red alert on the Support item.
    //
    // The agent files these while the owner is on another page, so waiting for a
    // navigation (or a slow poll) made the alert look like it only appeared on
    // refresh. Realtime is the primary trigger — support_requests is in the
    // supabase_realtime publication alongside orders/drivers/assignments. The
    // poll and the visibility handler stay as backstops for a dropped socket or
    // a laptop resumed from sleep.
    const [openSupport, setOpenSupport] = React.useState(0);
    React.useEffect(() => {
        if (!activeOrgId || !activeBusinessId) return;
        let active = true;

        const check = async () => {
            try {
                const count = await getOpenSupportCount(activeOrgId, activeBusinessId);
                if (active) setOpenSupport(count);
            } catch {
                /* a failed count must never break the sidebar */
            }
        };

        void check();

        // Any insert/update on this business's requests changes the open count:
        // a new escalation raises it, resolving one lowers it.
        const supabase = createBrowserClient();
        const channel = supabase
            .channel(`support-alert-${activeBusinessId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'support_requests',
                    filter: `business_id=eq.${activeBusinessId}`,
                },
                () => { void check(); },
            )
            .subscribe();

        const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
        document.addEventListener('visibilitychange', onVisible);

        const id = setInterval(check, 60_000);

        return () => {
            active = false;
            clearInterval(id);
            document.removeEventListener('visibilitychange', onVisible);
            void supabase.removeChannel(channel);
        };
    }, [activeOrgId, activeBusinessId]);

    const navItems = (activeOrgId && activeBusinessId) ? getNavItems(activeOrgId, activeBusinessId) : [];
    const systemNavItems = (activeOrgId && activeBusinessId) ? getSystemNavItems(activeOrgId, activeBusinessId) : [];

    return (
        <Sidebar collapsible="icon" {...props}>
            <SidebarHeader>
                <div className="relative flex items-center min-h-8 pb-2 mb-2 border-b border-sidebar-border">
                    <div className="flex items-center gap-2 overflow-hidden transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0">
                        <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                            <Package className="size-4" />
                        </div>
                        <div className="grid flex-1 text-left text-sm leading-tight">
                            <span className="truncate font-bold text-lg">{app.name}</span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={toggleSidebar}
                        className="absolute right-0 flex size-8 items-center justify-center rounded-md hover:bg-sidebar-accent text-sidebar-foreground transition-colors"
                        title={state === "expanded" ? "Collapse Sidebar" : "Expand Sidebar"}
                        aria-label={state === "expanded" ? "Collapse sidebar" : "Expand sidebar"}
                    >
                        {state === "expanded" ? <PanelLeftClose className="size-4" /> : <PanelLeft className="size-4" />}
                    </button>
                </div>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <OrgSwitcher />
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <SidebarGroup>
                    <SidebarGroupLabel>{c.menuLabel}</SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            {navItems.map((item) => {
                                // Same treatment as the Settings setup nudge below, in
                                // red: waiting escalations are a person kept waiting, not
                                // a configuration reminder. The count lives in the tooltip
                                // so the item itself stays as quiet as its amber sibling.
                                const alert = item.name === 'Support' && openSupport > 0;
                                return (
                                    <SidebarMenuItem key={item.href}>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={pathname === item.href}
                                            tooltip={alert
                                                ? `${openSupport} customer${openSupport > 1 ? 's' : ''} waiting for a callback`
                                                : item.name}
                                            className={alert ? 'ring-1 ring-inset ring-red-500/70 text-red-700 dark:text-red-400' : ''}
                                        >
                                            <Link href={item.href}>
                                                <item.icon />
                                                <span>{item.name}</span>
                                                {alert && (
                                                    <>
                                                        <span className="ml-auto size-2 shrink-0 animate-pulse rounded-full bg-red-500" />
                                                        <span className="sr-only">
                                                            {openSupport} support request{openSupport > 1 ? 's' : ''} waiting
                                                        </span>
                                                    </>
                                                )}
                                            </Link>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>

                <SidebarGroup>
                    <SidebarGroupLabel>{c.systemLabel}</SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            {systemNavItems.map((item) => {
                                const nudge = needsSetup && item.name === 'Settings';
                                return (
                                    <SidebarMenuItem key={item.href}>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={pathname === item.href}
                                            tooltip={nudge ? 'Finish setting up your business' : item.name}
                                            className={nudge ? 'ring-1 ring-inset ring-amber-400/70 text-amber-700 dark:text-amber-400' : ''}
                                        >
                                            <Link href={item.href}>
                                                <item.icon />
                                                <span>{item.name}</span>
                                                {nudge && (
                                                    <span className="ml-auto size-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
                                                )}
                                            </Link>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>
            </SidebarContent>

            <SidebarFooter>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                                <SidebarMenuButton
                                    size="lg"
                                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                                >
                                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                                        <User className="size-4" />
                                    </div>
                                    <div className="grid flex-1 text-left text-sm leading-tight">
                                        <span className="truncate font-semibold">
                                            {user?.email?.split('@')[0] ?? 'User'}
                                        </span>
                                        <span className="truncate text-xs">{user?.email ?? ''}</span>
                                    </div>
                                    <ChevronsUpDown className="ml-auto size-4" />
                                </SidebarMenuButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
                                side="bottom"
                                align="end"
                                sideOffset={4}
                            >
                                <DropdownMenuLabel className="p-0 font-normal">
                                    <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                                        <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-muted">
                                            <User className="size-4" />
                                        </div>
                                        <div className="grid flex-1 text-left text-sm leading-tight">
                                            <span className="truncate font-semibold">
                                                {user?.email?.split('@')[0] ?? 'User'}
                                            </span>
                                            <span className="truncate text-xs">{user?.email ?? ''}</span>
                                        </div>
                                    </div>
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <div className="px-2 py-1.5 flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">Theme</span>
                                    <ThemeToggle />
                                </div>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={logout} className="text-red-500 focus:text-red-600 focus:bg-red-50">
                                    <LogOut className="mr-2 size-4" />
                                    <span>{c.signOut}</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    );
}
