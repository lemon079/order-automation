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

    // Where an authenticated user goes when the URL does not name a business.
    // Resolving it here as "the oldest business of the first org" is what made
    // a second business unreachable — /businesses owns that choice now.
    const resolveHomePath = async (): Promise<string> => {
      const { data: biz } = await supabase
        .from("businesses")
        .select("id")
        .in(
          "organization_id",
          memberships.map((m) => m.organization_id),
        )
        .limit(1);
      return biz && biz.length > 0 ? "/businesses" : "/onboarding";
    };

    // Case B: User HAS organization(s).
    // Only bounce them off the AUTH pages — /onboarding must stay reachable so
    // an existing user can create an additional business.
    if (isAuthRoute) {
      if (request.method !== "GET") {
        return supabaseResponse;
      }
      const url = request.nextUrl.clone();
      url.pathname = await resolveHomePath();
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
        url.pathname = await resolveHomePath();
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
