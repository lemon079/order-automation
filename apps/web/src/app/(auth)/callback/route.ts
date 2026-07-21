import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const explicitNext = searchParams.get("next");

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Resolve the post-login destination: an explicit ?next, else the user's
      // org dashboard, else onboarding. (Replaces the removed /dashboard route.)
      let next = explicitNext;
      if (!next) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const { data: orgMember } = user
          ? await supabase
              .from("organization_members")
              .select("organization_id")
              .eq("user_id", user.id)
              .limit(1)
              .maybeSingle()
          : { data: null };

        // Dashboard routes are business-scoped — a bare /org/{id}/dashboard 404s.
        next = "/onboarding";
        if (orgMember?.organization_id) {
          const orgId = orgMember.organization_id;
          const { data: biz } = await supabase
            .from("businesses")
            .select("id")
            .eq("organization_id", orgId)
            .limit(1)
            .maybeSingle();
          if (biz?.id) next = `/org/${orgId}/business/${biz.id}/dashboard`;
        }
      }

      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocalEnv = process.env.NODE_ENV === "development";
      if (isLocalEnv) {
        return NextResponse.redirect(`${origin}${next}`);
      } else if (forwardedHost) {
        return NextResponse.redirect(`https://${forwardedHost}${next}`);
      } else {
        return NextResponse.redirect(`${origin}${next}`);
      }
    }
  }

  // return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/signin?error=auth_callback_error`);
}
