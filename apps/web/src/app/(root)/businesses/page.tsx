import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Package, PlusCircle, Check } from 'lucide-react';
import { listUserBusinesses, selectBusiness } from '@/app/actions/businesses';
import { BusinessLogo } from '@/components/business-logo';
import { LAST_ACTIVE_BUSINESS_COOKIE, ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';

export const metadata = { title: 'Your businesses' };

// Membership is per-user, so this page can never be statically cached.
export const dynamic = 'force-dynamic';

export default async function BusinessesPage() {
    const [businesses, cookieStore] = await Promise.all([
        listUserBusinesses(),
        cookies(),
    ]);

    // Nothing to pick between — the only useful destination is creating one.
    if (businesses.length === 0) {
        redirect(ROUTES.onboarding);
    }

    const currentId = cookieStore.get(LAST_ACTIVE_BUSINESS_COOKIE)?.value;

    return (
        <div className="mx-auto w-full max-w-4xl px-6 py-12">
            <div className="mb-8 flex items-center gap-2 font-bold text-xl">
                <div className="rounded-lg bg-primary p-1.5 text-primary-foreground">
                    <Package className="h-5 w-5" />
                </div>
                <span>{content.app.name}</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight">Your businesses</h1>
            <p className="mt-1 text-muted-foreground">
                Pick the one you want to work on. You can switch at any time.
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {businesses.map((business) => {
                    const isCurrent = business.id === currentId;
                    return (
                        <form key={business.id} action={selectBusiness}>
                            <input type="hidden" name="orgId" value={business.orgId} />
                            <input type="hidden" name="businessId" value={business.id} />
                            <button
                                type="submit"
                                className={`flex w-full items-center gap-4 rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/50 hover:bg-accent ${
                                    isCurrent ? 'border-primary ring-1 ring-primary' : ''
                                }`}
                            >
                                <BusinessLogo
                                    name={business.name}
                                    logoUrl={business.logoUrl}
                                    className="size-12"
                                    textClassName="text-base"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="truncate font-semibold">{business.name}</div>
                                    <div className="truncate text-sm capitalize text-muted-foreground">
                                        {business.businessType.replace(/[_-]+/g, ' ')} · {business.role}
                                    </div>
                                </div>
                                {isCurrent && (
                                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                                        <Check className="size-4" /> Current
                                    </span>
                                )}
                            </button>
                        </form>
                    );
                })}

                <Link
                    href={ROUTES.onboarding}
                    className="flex items-center gap-4 rounded-xl border border-dashed bg-card/50 p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent"
                >
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border bg-background">
                        <PlusCircle className="size-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="font-semibold">Create new business</div>
                        <div className="text-sm text-muted-foreground">
                            Set up another storefront or branch.
                        </div>
                    </div>
                </Link>
            </div>
        </div>
    );
}
