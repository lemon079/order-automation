'use client';

import { AppSidebar } from '@/components/layout/app-sidebar';
import { SidebarProvider, SidebarInset, SidebarTrigger, Separator } from '@repo/ui';
import { OrganizationProvider } from '@/contexts/organization-context';
import type { OrganizationMember } from '@/app/actions/organizations';
import content from '@/lib/content.json';

const app = content.app;

export default function OrgLayoutClient({
    children,
    initialOrgs,
}: {
    children: React.ReactNode;
    initialOrgs?: OrganizationMember[];
}) {
    return (
        <OrganizationProvider initialOrgs={initialOrgs}>
            <SidebarProvider defaultOpen={false}>
                <AppSidebar />
                <SidebarInset>
                    <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4 md:hidden bg-card text-card-foreground">
                        <SidebarTrigger className="-ml-1" />
                        <Separator orientation="vertical" className="mr-2 h-4" />
                        <span className="font-bold text-lg">{app.name}</span>
                    </header>
                    <main className="flex-1 overflow-auto p-4 md:p-8 bg-muted/10">
                        {children}
                    </main>
                </SidebarInset>
            </SidebarProvider>
        </OrganizationProvider>
    );
}
