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
import { useAuth } from '@/contexts/auth-context';
import { ThemeToggle } from '@/components/theme-toggle';
import { getNavItems, getSystemNavItems } from '@/lib/constants';
import { useOrganization } from '@/contexts/organization-context';
import content from '@/lib/content.json';

const c = content.sidebar;
const app = content.app;

function OrgSwitcher() {
    const { orgs, activeOrg, switchOrg } = useOrganization();

    const getInitials = (name: string) =>
        name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        {activeOrg ? (
                            <span className="text-xs font-semibold">{getInitials(activeOrg.name)}</span>
                        ) : (
                            <Building2 className="size-4" />
                        )}
                    </div>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                        <span className="truncate font-semibold">
                            {activeOrg?.name ?? "Select Business"}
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

                {orgs.map((member) => {
                    const org = member.organizations;
                    const isActive = org.id === activeOrg?.id;

                    return (
                        <DropdownMenuItem
                            key={org.id}
                            onClick={() => switchOrg(member.organization_id)}
                            className="gap-2 p-2"
                        >
                            <div className="flex size-6 items-center justify-center rounded-sm bg-primary/10 text-primary text-xs font-semibold">
                                {getInitials(org.name)}
                            </div>
                            <div className="flex flex-col min-w-0 flex-1">
                                <span className="text-sm truncate">
                                    {org.name}
                                </span>
                                <span className="text-xs text-muted-foreground capitalize">
                                    {member.role}
                                </span>
                            </div>
                            {isActive && <Check className="ml-auto size-4 text-primary" />}
                        </DropdownMenuItem>
                    );
                })}
                <DropdownMenuSeparator />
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
                        onClick={toggleSidebar} 
                        className="absolute right-0 flex size-8 items-center justify-center rounded-md hover:bg-sidebar-accent text-sidebar-foreground transition-colors" 
                        title={state === "expanded" ? "Collapse Sidebar" : "Expand Sidebar"}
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
                            {navItems.map((item) => (
                                <SidebarMenuItem key={item.href}>
                                    <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={item.name}>
                                        <Link href={item.href}>
                                            <item.icon />
                                            <span>{item.name}</span>
                                        </Link>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            ))}
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>

                <SidebarGroup>
                    <SidebarGroupLabel>{c.systemLabel}</SidebarGroupLabel>
                    <SidebarGroupContent>
                        <SidebarMenu>
                            {systemNavItems.map((item) => (
                                <SidebarMenuItem key={item.href}>
                                    <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={item.name}>
                                        <Link href={item.href}>
                                            <item.icon />
                                            <span>{item.name}</span>
                                        </Link>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            ))}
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
