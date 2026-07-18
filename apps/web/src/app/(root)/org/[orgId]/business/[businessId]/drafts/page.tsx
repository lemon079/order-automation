import { getPendingDrafts } from "@/app/actions/drafts";
import { DraftCard } from "@/components/drafts/draft-card";
import { ListChecks } from "lucide-react";
import content from "@/lib/content.json";

const c = content.drafts;

export const dynamic = "force-dynamic";

export default async function DraftsPage({
    params,
}: {
    params: Promise<{ orgId: string; businessId: string }>;
}) {
    const { orgId } = await params;
    const drafts = await getPendingDrafts(orgId);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">{c.title}</h1>
                        <p className="text-muted-foreground">
                            {c.subtitlePrefix} {drafts.length} {c.subtitleSuffix}
                        </p>
                    </div>
                </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {drafts.length > 0 ? (
                    drafts.map((draft) => <DraftCard key={draft.id} draft={draft} />)
                ) : (
                    <div className="col-span-full flex flex-col items-center justify-center p-12 border-2 border-dashed rounded-lg bg-muted/50 text-muted-foreground">
                        <ListChecks className="h-12 w-12 mb-4 opacity-50" />
                        <p className="text-lg font-medium">{c.empty.title}</p>
                        <p className="text-sm">{c.empty.subtitle}</p>
                    </div>
                )}
            </div>
        </div>
    );
}
