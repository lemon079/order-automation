import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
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
    "/api/twilio",
    "/api/process-calls",
    "/api/driver",
    "/api/health",
    "/api/v1/webhook",
  ];

  const isPublicPath = publicPaths.some(
    (path) => request.nextUrl.pathname === path,
  );
  const isPublicApi = publicApiPrefixes.some((prefix) =>
    request.nextUrl.pathname.startsWith(prefix),
  );

  // Redirect unauthenticated users to signin
  if (!user && !isPublicPath && !isPublicApi) {
    const url = request.nextUrl.clone();
    url.pathname = "/signin";
    return NextResponse.redirect(url);
  }

  // Redirect authenticated users away from auth pages, straight to their
  // org dashboard (or onboarding if they have no org yet).
  if (
    user &&
    (request.nextUrl.pathname === "/signin" ||
      request.nextUrl.pathname === "/signup")
  ) {
    const { data: orgMember } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();
    const url = request.nextUrl.clone();
    url.pathname = orgMember?.organization_id
      ? `/org/${orgMember.organization_id}/dashboard`
      : "/onboarding";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
