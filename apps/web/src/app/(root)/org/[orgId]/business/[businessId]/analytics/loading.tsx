import AnalyticsSkeleton from "./analytics-skeleton";

/**
 * Route-level fallback, shown while the server component for this route is
 * still being produced — i.e. on the very first navigation to /analytics.
 *
 * Every other page in this app already has one; analytics was the only route
 * without, so navigating to it showed the previous page frozen until the whole
 * route resolved.
 *
 * This intentionally reuses the same skeleton as the in-page Suspense boundary.
 * They cover different moments — this one the route transition, that one the
 * query — but the user should not be able to tell the difference, and two
 * skeletons that drift apart would produce a visible jump between them.
 */
export default function Loading() {
  return (
    <div className="space-y-6">
      {/* The real page renders its heading instantly, so the fallback shows it
          too rather than a grey block that then swaps to text. */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Analytics</h1>
          <p className="text-muted-foreground">
            How much of your ordering runs without you.
          </p>
        </div>
      </div>
      <AnalyticsSkeleton />
    </div>
  );
}
