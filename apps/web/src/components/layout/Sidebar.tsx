
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { LogOut, User, Menu, ChevronsUpDown, Check, Building2, PlusCircle } from 'lucide-react';
import {
    Separator, Button, Sheet, SheetContent, SheetTrigger, SheetTitle,
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
    DropdownMenuSeparator, DropdownMenuTrigger,
} from '@repo/ui';
import { useAuth } from '@/contexts/auth-context';
import { ThemeToggle } from '@/components/theme-toggle';
import { Package } from 'lucide-react';
import { getNavItems, getSystemNavItems, APP_NAME } from '@/lib/constants';
import { useOrganization } from '@/contexts/organization-context';
import content from '@/lib/content.json';

const c = content.sidebar;
const app = content.app;

interface SidebarContentProps {
    className?: string;
    onLinkClick?: () => void;
}

function OrgSwitcher() {
    const { orgs, activeOrg, switchOrg } = useOrganization();

    const getInitials = (name: string) =>
        name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    className="w-full h-12 px-3 rounded-lg border border-border/50 hover:bg-muted/50"
                >
                    <div className="flex w-full items-center justify-between gap-3">
                        {/* Left side */}
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="size-8 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold shrink-0">
                                {activeOrg ? (
                                    getInitials(activeOrg.name)
                                ) : (
                                    <Building2 className="size-4" />
                                )}
                            </div>

                            <span className="text-sm font-medium truncate">
                                {activeOrg?.name ?? "Select Business"}
                            </span>
                        </div>

                        {/* Right side */}
                        <ChevronsUpDown className="size-4 text-muted-foreground shrink-0" />
                    </div>
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent
                align="start"
                sideOffset={8}
                className="
    w-[--radix-dropdown-menu-trigger-width]
    min-w-[240px]
    rounded-xl
    border
    bg-popover
    text-popover-foreground
    shadow-md
    p-2
    z-50
  "
            >
                <DropdownMenuLabel className="px-2 text-xs font-medium text-muted-foreground">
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
                            className="flex items-center gap-3 px-2 py-2 rounded-md cursor-pointer"
                        >
                            <div className="size-8 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold shrink-0">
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

                            {isActive && (
                                <Check className="size-4 text-primary shrink-0" />
                            )}
                        </DropdownMenuItem>
                    );
                })}

                <DropdownMenuSeparator />

                <DropdownMenuItem asChild className="px-2 py-2 rounded-md">
                    <Link
                        href="/onboarding"
                        className="flex items-center gap-3"
                    >
                        <PlusCircle className="size-4 text-muted-foreground" />
                        <span className="text-sm">
                            Create new business
                        </span>
                    </Link>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

function SidebarContent({ className, onLinkClick }: SidebarContentProps) {
    const pathname = usePathname();
    const params = useParams();
    const activeOrgId = params?.orgId as string || '';
    const { user, logout } = useAuth();

    // Safely fallback if no orgId is present yet (e.g. during redirect)
    const navItems = activeOrgId ? getNavItems(activeOrgId) : [];
    const systemNavItems = activeOrgId ? getSystemNavItems(activeOrgId) : [];

    return (
        <div className={cn('flex h-full flex-col bg-card text-card-foreground', className)}>

            {/* Header: Logo + Theme Toggle */}
            <div className="flex h-16 items-center justify-between border-b px-4">
                <div className="flex items-center gap-2">
                    <div className="bg-primary text-primary-foreground p-1 rounded-md">
                        <Package className="h-5 w-5" />
                    </div>
                    <span className="font-bold text-lg">{app.name}</span>
                </div>
                <ThemeToggle />
            </div>

            {/* Org Switcher */}
            <div className="px-3 pt-3">
                <OrgSwitcher />
            </div>

            <div className="flex-1 overflow-auto py-4 px-3">
                {/* Main Nav */}
                <div className="mb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {c.menuLabel}
                </div>
                <nav className="grid items-start gap-1">
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={onLinkClick}
                            className={cn(
                                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all hover:bg-accent hover:text-accent-foreground',
                                pathname === item.href
                                    ? 'bg-primary/10 text-primary border-l-4 border-primary pl-2'
                                    : 'text-muted-foreground hover:bg-accent/50'
                            )}
                        >
                            <item.icon className="size-4" />
                            {item.name}
                        </Link>
                    ))}
                </nav>

                <Separator className="my-4" />

                {/* System Nav */}
                <div className="mb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {c.systemLabel}
                </div>
                <nav className="grid items-start gap-1">
                    {systemNavItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={onLinkClick}
                            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all text-muted-foreground hover:bg-accent/50"
                        >
                            <item.icon className="size-4" />
                            {item.name}
                        </Link>
                    ))}
                </nav>
            </div>

            {/* Footer: User + Sign Out */}
            <div className="border-t p-4">
                <div className="flex items-center gap-3 mb-3 px-2">
                    <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                        <User className="size-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <p className="text-sm font-medium truncate">{user?.email?.split('@')[0] ?? 'User'}</p>
                        <p className="text-xs text-muted-foreground truncate">{user?.email ?? ''}</p>
                    </div>
                </div>
                <Button variant="outline" className="w-full justify-start text-muted-foreground" size="sm" onClick={logout}>
                    <LogOut className="mr-2 size-4" /> {c.signOut}
                </Button>
            </div>
        </div>
    );
}

export function Sidebar() {
    return (
        <div className="hidden md:flex w-64 flex-col border-r h-full">
            <SidebarContent />
        </div>
    );
}

export function MobileSidebar() {
    const [open, setOpen] = useState(false);

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden">
                    <Menu className="h-6 w-6" />
                    <span className="sr-only">{c.toggleMenuSr}</span>
                </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-64 border-r">
                <SheetTitle className="sr-only">{c.navigationMenuSr}</SheetTitle>
                <SidebarContent onLinkClick={() => setOpen(false)} />
            </SheetContent>
        </Sheet>
    );
}
