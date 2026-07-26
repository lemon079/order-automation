import { getDriversForOrg } from "@/app/actions/drivers";
import DriversClient from "./drivers-client";

interface DriversPageProps {
  params: Promise<{ orgId: string; businessId: string }>;
}

export default async function DriversPage({ params }: DriversPageProps) {
  const { orgId } = await params;
  const drivers = await getDriversForOrg(orgId);

  return <DriversClient initialDrivers={drivers} orgId={orgId} />;
}
