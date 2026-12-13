import content from '@/lib/content.json';
import { getBusinessSettings } from '@/app/actions/settings';
import { getBusinessKnowledge } from '@/app/actions/knowledge';
import { ProfileSettings } from '@/components/settings/profile-settings';
import { BusinessSettings } from '@/components/settings/business-settings';
import { KnowledgeSettings } from '@/components/settings/knowledge-settings';

const c = content.settings;

export default async function SettingsPage({
    params,
}: {
    params: Promise<{ orgId: string; businessId: string }>;
}) {
    const { orgId, businessId } = await params;

    const [initialSettings, initialKnowledge] = await Promise.all([
        getBusinessSettings(orgId, businessId),
        getBusinessKnowledge(orgId, businessId),
    ]);

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-3xl font-bold">{c.title}</h1>
                <p className="text-muted-foreground">{c.subtitle}</p>
            </div>

            <ProfileSettings content={c.profile} />

            <BusinessSettings
                key={businessId}
                orgId={orgId}
                businessId={businessId}
                initialSettings={initialSettings}
            />

            <KnowledgeSettings
                key={businessId}
                orgId={orgId}
                businessId={businessId}
                initialItems={initialKnowledge}
                initialSettings={initialSettings}
            />
        </div>
    );
}
