'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from 'next-themes';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Label, Switch, Separator, Skeleton } from '@repo/ui';
import { Bell, Palette } from 'lucide-react';
import content from '@/lib/content.json';
import { ProfileSettings } from '@/components/settings/profile-settings';
import { BusinessSettings } from '@/components/settings/business-settings';
import { KnowledgeSettings } from '@/components/settings/knowledge-settings';
import { SecuritySettings } from '@/components/settings/security-settings';
import { DangerZone } from '@/components/settings/danger-zone';

const c = content.settings;

export default function SettingsPage() {
    const { loading: authLoading } = useAuth();
    const { theme, setTheme } = useTheme();
    const params = useParams();
    const orgId = params?.orgId as string | undefined;
    const businessId = params?.businessId as string | undefined;

    if (authLoading) {
        return (
            <div className="p-6 space-y-6">
                <div>
                    <Skeleton className="h-9 w-40 mb-2" />
                    <Skeleton className="h-5 w-72" />
                </div>
                <Skeleton className="h-64 w-full rounded-xl" />
                <Skeleton className="h-48 w-full rounded-xl" />
                <Skeleton className="h-40 w-full rounded-xl" />
            </div>
        );
    }

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-3xl font-bold">{c.title}</h1>
                <p className="text-muted-foreground">{c.subtitle}</p>
            </div>

            <ProfileSettings content={c.profile} />
            
            {orgId && businessId && <BusinessSettings orgId={orgId} businessId={businessId} />}

            {orgId && businessId && <KnowledgeSettings orgId={orgId} businessId={businessId} />}

            <SecuritySettings content={c.security} />

            {/* ─── Notifications ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Bell className="h-5 w-5" />
                        <CardTitle>{c.notifications.title}</CardTitle>
                    </div>
                    <CardDescription>{c.notifications.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {c.notifications.items.map((item: { id: string; label: string; description: string; defaultChecked?: boolean }, idx: number) => (
                        <div key={item.id}>
                            {idx > 0 && <Separator className="mb-4" />}
                            <div className="flex items-center justify-between">
                                <div className="space-y-0.5">
                                    <Label htmlFor={item.id}>{item.label}</Label>
                                    <p className="text-sm text-muted-foreground">{item.description}</p>
                                </div>
                                <Switch id={item.id} defaultChecked={item.defaultChecked} />
                            </div>
                        </div>
                    ))}
                </CardContent>
            </Card>

            {/* ─── Appearance ─── */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Palette className="h-5 w-5" />
                        <CardTitle>{c.appearance.title}</CardTitle>
                    </div>
                    <CardDescription>{c.appearance.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                            <Label htmlFor="dark-mode">{c.appearance.darkMode.label}</Label>
                            <p className="text-sm text-muted-foreground">{c.appearance.darkMode.description}</p>
                        </div>
                        <Switch id="dark-mode" checked={theme === 'dark'} onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')} />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                            <Label htmlFor="compact-view">{c.appearance.compactView.label}</Label>
                            <p className="text-sm text-muted-foreground">{c.appearance.compactView.description}</p>
                        </div>
                        <Switch id="compact-view" />
                    </div>
                </CardContent>
            </Card>

            <DangerZone content={c.dangerZone} />
        </div>
    );
}
