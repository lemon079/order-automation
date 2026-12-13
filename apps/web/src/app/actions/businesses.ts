"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@repo/shared/supabase/server";
import { LAST_ACTIVE_BUSINESS_COOKIE, ROUTES } from "@/lib/constants";

export interface BusinessSummary {
  id: string;
  name: string;
  businessType: string;
  logoUrl: string | null;
  orgId: string;
  orgName: string;
  role: string;
}

interface MembershipRow {
  organization_id: string;
  role: string;
  organizations: {
    id: string;
    name: string;
    businesses: {
      id: string;
      name: string;
      business_type: string;
      logo_url: string | null;
      created_at: string;
    }[] | null;
  } | null;
}

/**
 * Every business the caller can reach, across every organization they belong
 * to. The app used to derive "the" business as the oldest row of the first org,
 * which left a second business unreachable except by typing its URL.
 */
export async function listUserBusinesses(): Promise<BusinessSummary[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("organization_members")
    .select(
      `
      organization_id,
      role,
      organizations (
        id,
        name,
        businesses (
          id,
          name,
          business_type,
          logo_url,
          created_at
        )
      )
    `,
    )
    .eq("user_id", user.id);

  if (error) {
    console.error("Failed to list businesses:", error.message);
    return [];
  }

  return ((data as unknown as MembershipRow[]) ?? [])
    .flatMap((member) =>
      (member.organizations?.businesses ?? []).map((business) => ({
        id: business.id,
        name: business.name,
        businessType: business.business_type,
        logoUrl: business.logo_url,
        orgId: member.organization_id,
        orgName: member.organizations?.name ?? business.name,
        role: member.role,
        createdAt: business.created_at,
      })),
    )
    .sort(
      (a, b) =>
        a.orgName.localeCompare(b.orgName) ||
        a.createdAt.localeCompare(b.createdAt),
    )
    .map(
      ({ id, name, businessType, logoUrl, orgId, orgName, role }) => ({
        id,
        name,
        businessType,
        logoUrl,
        orgId,
        orgName,
        role,
      }),
    );
}

/**
 * Remember the picked business and open it. Membership is re-verified here
 * because the ids arrive from a form the client controls — without it a crafted
 * post would plant another tenant's id in the cookie that later redirects read.
 */
export async function selectBusiness(formData: FormData) {
  const orgId = String(formData.get("orgId") ?? "");
  const businessId = String(formData.get("businessId") ?? "");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(ROUTES.signin);

  const { data: membership } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("organization_id", orgId)
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: business } = membership
    ? await supabase
        .from("businesses")
        .select("id")
        .eq("id", businessId)
        .eq("organization_id", orgId)
        .maybeSingle()
    : { data: null };

  if (!business) redirect(ROUTES.businesses);

  const cookieStore = await cookies();
  const options = {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
  cookieStore.set(LAST_ACTIVE_BUSINESS_COOKIE, businessId, options);
  // The org cookie is what the middleware already keys off; keeping the two in
  // step stops a redirect from landing on a business in a different org.
  cookieStore.set("lastActiveOrg", orgId, options);

  redirect(ROUTES.dashboard(orgId, businessId));
}
