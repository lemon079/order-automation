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
      // Resolve the post-login destination: an explicit ?next, else the
      // business picker, else onboarding. Picking a business here would land
      // multi-business users on whichever one happened to be created first.
      let next = explicitNext;
      if (!next) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const { data: orgMembers } = user
          ? await supabase
              .from("organization_members")
              .select("organization_id")
              .eq("user_id", user.id)
          : { data: null };

        next = "/onboarding";
        if (orgMembers && orgMembers.length > 0) {
          const { data: biz } = await supabase
            .from("businesses")
            .select("id")
            .in(
              "organization_id",
              orgMembers.map((m) => m.organization_id),
            )
            .limit(1);
          if (biz && biz.length > 0) next = "/businesses";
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
