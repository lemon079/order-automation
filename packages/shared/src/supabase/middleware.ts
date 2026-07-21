import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { Database } from "../schemas/database.types";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Public paths that don't require authentication
  const publicPaths = [
    "/",
    "/signin",
    "/signup",
    "/callback",
    "/signout",
    "/forgot-password",
    "/reset-password",
  ];
  const publicApiPrefixes = [
    "/api/process-calls",
    "/api/driver",
    "/api/health",
    "/api/v1/webhook",
  ];

  const pathname = request.nextUrl.pathname;
  const isPublicPath = publicPaths.some((path) => pathname === path);
  const isPublicApi = publicApiPrefixes.some((prefix) =>
    pathname.startsWith(prefix),
  );

  // 1. Redirect unauthenticated users to signin
  if (!user) {
    if (!isPublicPath && !isPublicApi) {
      if (request.method !== "GET") {
        return new NextResponse("Unauthorized", { status: 401 });
      }
      const url = request.nextUrl.clone();
      url.pathname = "/signin";
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  // 2. Authenticated user routing logic
  const isOrgRoute = pathname.startsWith("/org/");
  const isAuthRoute = pathname === "/signin" || pathname === "/signup";
  const isOnboardingRoute = pathname === "/onboarding";

  if (isOrgRoute || isAuthRoute || isOnboardingRoute) {
    // Query organization memberships
    const { data: memberships } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id);

    const hasOrg = memberships && memberships.length > 0;
    const firstOrgId = hasOrg ? memberships[0].organization_id : null;

    // Resolve which active organization to use
    const lastActiveOrgCookie = request.cookies.get("lastActiveOrg")?.value;
    const isStoredOrgValid =
      lastActiveOrgCookie &&
      memberships?.some((m) => m.organization_id === lastActiveOrgCookie);
    const activeOrgId = isStoredOrgValid ? lastActiveOrgCookie : firstOrgId;

    // Case A: User has NO organization
    if (!hasOrg) {
      if (!isOnboardingRoute) {
        if (request.method !== "GET") {
          return new NextResponse("Onboarding required", { status: 400 });
        }
        const url = request.nextUrl.clone();
        url.pathname = "/onboarding";
        return NextResponse.redirect(url);
      }
      return supabaseResponse;
    }

    // Resolve the real dashboard path — routes are scoped to a business, so a
    // bare /org/{id}/dashboard does not exist and would 404.
    const resolveDashboardPath = async (
      orgId: string | null,
    ): Promise<string> => {
      if (!orgId) return "/onboarding";
      const { data: biz } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .limit(1)
        .maybeSingle();
      return biz?.id
        ? `/org/${orgId}/business/${biz.id}/dashboard`
        : "/onboarding";
    };

    // Case B: User HAS organization(s).
    // Only bounce them off the AUTH pages — /onboarding must stay reachable so
    // an existing user can create an additional business.
    if (isAuthRoute) {
      if (request.method !== "GET") {
        return supabaseResponse;
      }
      const url = request.nextUrl.clone();
      url.pathname = await resolveDashboardPath(activeOrgId);
      return NextResponse.redirect(url);
    }

    if (isOrgRoute) {
      const pathParts = pathname.split("/");
      const requestedOrgId = pathParts[2];
      const isMember = memberships.some(
        (m) => m.organization_id === requestedOrgId,
      );

      if (!isMember) {
        if (request.method !== "GET") {
          return new NextResponse("Forbidden", { status: 403 });
        }
        const url = request.nextUrl.clone();
        url.pathname = await resolveDashboardPath(activeOrgId);
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
