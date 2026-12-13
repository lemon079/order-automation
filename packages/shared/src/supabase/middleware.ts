import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { Database } from "../schemas/database.types";
import { isPublicApiPath, isPublicPagePath } from "./middleware-paths";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;

  // Routes authenticated by their own gate (driver JWT, Twilio signature,
  // CRON_SECRET, or open health check) skip Supabase session lookup entirely.
  if (isPublicApiPath(pathname)) {
    return supabaseResponse;
  }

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

  const isApiRoute = pathname === "/api" || pathname.startsWith("/api/");

  // 1. Reject unauthenticated API requests with JSON 401; redirect pages to /signin
  if (!user) {
    if (!isPublicPagePath(pathname)) {
      if (isApiRoute || request.method !== "GET") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  if (isOrgRoute || isAuthRoute || isOnboardingRoute || isApiRoute) {
    const { data: memberships } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id);

    const hasOrg = memberships && memberships.length > 0;

    // Case A: User has NO organization
    if (!hasOrg) {
      if (isApiRoute) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!isOnboardingRoute) {
        if (request.method !== "GET") {
          return NextResponse.json(
            { error: "Onboarding required" },
            { status: 400 },
          );
        }
        const url = request.nextUrl.clone();
        url.pathname = "/onboarding";
        return NextResponse.redirect(url);
      }
      return supabaseResponse;
    }

    // Authenticated API calls with an explicit orgId must belong to that org.
    if (isApiRoute) {
      const requestedOrgId = request.nextUrl.searchParams.get("orgId");
      if (
        requestedOrgId &&
        !memberships.some((m) => m.organization_id === requestedOrgId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return supabaseResponse;
    }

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

    // Case B: User HAS organization(s). Keep /onboarding reachable for extra businesses.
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
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        const url = request.nextUrl.clone();
        url.pathname = await resolveHomePath();
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
