import { Skeleton } from '@repo/ui';

export default function OnboardingLoading() {
    return (
        <div className="min-h-svh bg-background text-foreground">
            <div className="mx-auto flex min-h-svh w-full max-w-lg flex-col items-center justify-center px-6 py-12">
                <div className="mb-8 flex items-center gap-2.5">
                    <Skeleton className="h-9 w-9 rounded-lg" />
                    <Skeleton className="h-6 w-28" />
                </div>

                <div className="mb-8 flex items-center justify-center gap-4">
                    <div className="flex flex-col items-center gap-1.5">
                        <Skeleton className="h-8 w-8 rounded-full" />
                        <Skeleton className="h-3 w-16" />
                    </div>
                    <Skeleton className="mb-5 h-0.5 w-16 rounded-full" />
                    <div className="flex flex-col items-center gap-1.5">
                        <Skeleton className="h-8 w-8 rounded-full" />
                        <Skeleton className="h-3 w-16" />
                    </div>
                </div>

                <div className="w-full rounded-xl border bg-card p-6 shadow-sm space-y-5">
                    <div className="space-y-2">
                        <Skeleton className="h-6 w-52" />
                        <Skeleton className="h-4 w-72" />
                    </div>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-36" />
                            <Skeleton className="h-11 w-full" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-28" />
                            <Skeleton className="h-11 w-full" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-32" />
                            <Skeleton className="h-11 w-full" />
                        </div>
                        <Skeleton className="h-11 w-full" />
                    </div>
                </div>
            </div>
        </div>
    );
}
