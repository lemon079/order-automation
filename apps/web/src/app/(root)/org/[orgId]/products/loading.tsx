import { Skeleton } from "@repo/ui";

export default function ProductsLoading() {
    return (
        <div className="p-6 max-w-7xl mx-auto flex-1 h-[calc(100vh-theme(spacing.16))] flex flex-col w-full">
            <div className="flex justify-between items-center mb-6">
                <div>
                    <Skeleton className="h-8 w-40 mb-2" />
                    <Skeleton className="h-4 w-64 md:block hidden" />
                </div>
                <div className="flex gap-2">
                    <Skeleton className="h-10 w-28 md:block hidden" />
                    <Skeleton className="h-10 w-28" />
                </div>
            </div>
            
            <Skeleton className="h-12 w-full mb-4" />
            <Skeleton className="flex-1 w-full rounded-md" />
        </div>
    );
}
