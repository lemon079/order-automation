import { Skeleton } from '@repo/ui';

export default function AuthLoading() {
    return (
        <div className="light grid min-h-svh lg:grid-cols-2 bg-background text-foreground">
            {/* Left side skeleton */}
            <div className="flex flex-col gap-4 p-6 md:p-10">
                {/* Logo */}
                <Skeleton className="h-8 w-36" />
                {/* Form area */}
                <div className="flex flex-1 items-center justify-center">
                    <div className="w-full max-w-sm space-y-6">
                        <div className="space-y-2">
                            <Skeleton className="h-8 w-48" />
                            <Skeleton className="h-4 w-64" />
                        </div>
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Skeleton className="h-4 w-12" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <div className="space-y-2">
                                <Skeleton className="h-4 w-16" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <Skeleton className="h-10 w-full" />
                        </div>
                    </div>
                </div>
            </div>
            {/* Right side image skeleton */}
            <Skeleton className="hidden lg:block h-full w-full" />
        </div>
    );
}
