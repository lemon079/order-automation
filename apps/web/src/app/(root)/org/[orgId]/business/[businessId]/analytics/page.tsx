import AnalyticsClient from "./analytics-client";

interface AnalyticsPageProps {
  params: Promise<{ orgId: string; businessId: string }>;
}

/**
 * The range lives in the client so changing it does not round-trip the route.
 * The first fetch therefore also happens client-side — see AnalyticsClient,
 * which renders skeletons until it lands.
 */
export default async function AnalyticsPage({ params }: AnalyticsPageProps) {
  const { businessId } = await params;
  return <AnalyticsClient businessId={businessId} />;
}
