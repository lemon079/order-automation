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
    "/manifest.webmanifest",
    "/manifest.json",
    "/robots.txt",
    "/sitemap.xml",
    "/icon",
    "/apple-icon",
    "/favicon.ico",
  ];
  // Routes authenticated by something other than a browser session, so the
  // session middleware must not intercept them. Each enforces its own gate:
  // /api/driver checks its JWT, /api/v1/webhook validates the Twilio
  // signature, /api/cron requires a bearer CRON_SECRET, and /api/health is
  // deliberately open.
  //
  // /api/cron was missing here, which redirected an unauthenticated GET to
  // /signin with a 307 before the route's own secret check could run. An
  // external scheduler holding a valid token was therefore turned away and
  // CRON_SECRET gated nothing. Offer expiry did not actually stall, because
  // the pg_cron job sweeps inside Postgres — which is exactly why this could
  // sit unnoticed.
  const publicApiPrefixes = [
    "/api/driver",
    "/api/health",
    "/api/v1/webhook",
    "/api/cron",
  ];

  const pathname = request.nextUrl.pathname;
  const isPublicPath = publicPaths.some((path) => pathname === path);
  // Match whole path segments, not raw string prefixes. A bare startsWith let
  // "/api/drivers" — the session-authenticated admin route — match the
  // "/api/driver" entry meant for the driver app, so the middleware waved it
  // through. That route checks its own session and returned 401 regardless, but
  // it meant the middleware was protecting nothing there, and any future
  // /api/driver* route that forgot its own check would have been open.
  const isPublicApi = publicApiPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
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
