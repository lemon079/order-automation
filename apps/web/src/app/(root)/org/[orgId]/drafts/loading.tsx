import { Skeleton } from "@repo/ui";

export default function DraftsLoading() {
    return (
        <div className="p-6 max-w-7xl mx-auto flex-1 h-[calc(100vh-theme(spacing.16))] flex flex-col w-full">
            <div className="flex justify-between items-center mb-6">
                <div>
                    <Skeleton className="h-8 w-40 mb-2" />
                    <Skeleton className="h-4 w-64 md:block hidden" />
                </div>
            </div>
            
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                    <Skeleton key={i} className="h-48 w-full rounded-xl" />
                ))}
            </div>
        </div>
    );
}
