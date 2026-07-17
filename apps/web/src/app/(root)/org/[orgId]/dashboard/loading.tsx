import { Skeleton } from "@repo/ui";

export default function DashboardLoading() {
    return (
        <div className="flex flex-col h-[calc(100vh-theme(spacing.16))] overflow-hidden bg-muted/20">
            {/* Header Skeleton */}
            <div className="flex items-center justify-between p-4 bg-background border-b h-16 shrink-0">
                <Skeleton className="h-8 w-48" />
                <div className="flex gap-2">
                    <Skeleton className="h-9 w-64 md:flex hidden" />
                    <Skeleton className="h-9 w-24 md:flex hidden" />
                </div>
            </div>
            
            {/* Kanban Board Skeleton */}
            <div className="flex-1 overflow-x-auto overflow-y-hidden p-4">
                <div className="flex gap-4 h-full min-w-max">
                    {[1, 2, 3, 4].map((col) => (
                        <div key={col} className="w-80 flex flex-col gap-4">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-32 w-full" />
                            <Skeleton className="h-40 w-full" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
