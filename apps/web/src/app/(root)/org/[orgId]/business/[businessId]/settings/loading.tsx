import { Skeleton } from "@repo/ui";

/**
 * Route-level fallback. Settings was the only page under /business/[businessId]
 * without one, so navigating here rendered nothing until the client components
 * mounted — and the absence of this Suspense boundary made the segment's tree
 * differ from every sibling route's.
 */
export default function Loading() {
    return (
        <div className="p-6 space-y-6">
            <div>
                <Skeleton className="h-9 w-40 mb-2" />
                <Skeleton className="h-5 w-72" />
            </div>
            <Skeleton className="h-56 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
        </div>
    );
}
