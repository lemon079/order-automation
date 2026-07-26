'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { Card, CardHeader, CardTitle, CardContent, Skeleton } from '@repo/ui';
import { Loader2 } from 'lucide-react';
import content from '@/lib/content.json';
import { ProfileSettings } from '@/components/settings/profile-settings';
import { BusinessSettings } from '@/components/settings/business-settings';
import { KnowledgeSettings } from '@/components/settings/knowledge-settings';
import { DangerZone } from '@/components/settings/danger-zone';

const c = content.settings;

export default function SettingsPage() {
    const { loading: authLoading } = useAuth();
    const params = useParams();
    const orgId = params?.orgId as string | undefined;
    const businessId = params?.businessId as string | undefined;

    if (authLoading) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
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
            
            {orgId && businessId ? (
                <BusinessSettings orgId={orgId} businessId={businessId} />
            ) : (
                <Card className="flex min-h-[280px] items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </Card>
            )}

            {orgId && businessId ? (
                <KnowledgeSettings orgId={orgId} businessId={businessId} />
            ) : (
                <Card className="flex min-h-[280px] items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </Card>
            )}

            <DangerZone content={c.dangerZone} />
        </div>
    );
}


