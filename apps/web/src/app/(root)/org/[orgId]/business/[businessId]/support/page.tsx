import { getSupportRequests } from "@/app/actions/support";
import SupportClient from "./support-client";

interface SupportPageProps {
  params: Promise<{ orgId: string; businessId: string }>;
}

export default async function SupportPage({ params }: SupportPageProps) {
  const { orgId, businessId } = await params;
  const requests = await getSupportRequests(orgId, businessId);

  return (
    <SupportClient
      initialRequests={requests}
      orgId={orgId}
      businessId={businessId}
    />
  );
}
