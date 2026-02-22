import { Skeleton } from '@repo/ui';

export default function OnboardingLoading() {
    return (
        <div className="light flex min-h-svh flex-col md:flex-row bg-background text-foreground">
            {/* Left image skeleton */}
            <Skeleton className="relative hidden w-1/2 lg:block h-screen" />
            {/* Right form skeleton */}
            <div className="flex flex-1 items-center justify-center p-6 md:p-10">
                <div className="w-full max-w-md space-y-8">
                    {/* Step indicator */}
                    <div className="flex items-center justify-center gap-2">
                        <Skeleton className="h-2 w-16 rounded-full" />
                        <Skeleton className="h-2 w-8 rounded-full" />
                        <Skeleton className="h-2 w-8 rounded-full" />
                    </div>
                    <div className="space-y-3">
                        <Skeleton className="h-8 w-56" />
                        <Skeleton className="h-4 w-72" />
                    </div>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-24" />
                            <Skeleton className="h-11 w-full" />
                        </div>
                        <Skeleton className="h-11 w-full" />
                    </div>
                </div>
            </div>
        </div>
    );
}
