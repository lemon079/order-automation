import { Suspense } from "react";
import AnalyticsContent from "./analytics-content";
import AnalyticsSkeleton from "./analytics-skeleton";
import AnalyticsToolbar from "./analytics-toolbar";
import { parseRange } from "./range";

export const metadata = {
  title: "Analytics | Dashboard",
};

interface AnalyticsPageProps {
  params: Promise<{ orgId: string; businessId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/**
 * The page is a server component that renders its own shell and defers only the
 * part that needs data.
 *
 * Everything above the Suspense boundary — the title, the description, the
 * range picker, refresh and export — is knowable without touching the database,
 * so it is sent in the first byte of HTML. Only the numbers below wait.
 *
 * The previous version was one client component that fetched from a
 * `useEffect`, which meant the browser had to download the JS, hydrate, and
 * *then* start the request before anything at all appeared. It also put the
 * title behind the same loading state as the data, so a user saw grey blocks
 * where a heading could have been.
 *
 * `key={range}` on the boundary is deliberate: without it React keeps the
 * previous subtree mounted while the new range resolves, and the skeleton never
 * reappears. With it, changing the range visibly re-enters the loading state.
 */
export default async function AnalyticsPage({ params, searchParams }: AnalyticsPageProps) {
  const [{ businessId }, sp] = await Promise.all([params, searchParams]);
  const range = parseRange(sp.range);

  return (
    <div className="space-y-6">
      {/* Static shell — renders immediately, never waits for the query. */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Analytics</h1>
          <p className="text-muted-foreground">
            How much of your ordering runs without you.
          </p>
        </div>
        <AnalyticsToolbar businessId={businessId} range={range} />
      </div>

      <Suspense key={range} fallback={<AnalyticsSkeleton />}>
        <AnalyticsContent businessId={businessId} range={range} />
      </Suspense>
    </div>
  );
}
