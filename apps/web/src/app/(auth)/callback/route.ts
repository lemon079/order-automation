import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";

const SAFE_RELATIVE_PATH = /^\/(?!\/|\\)/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function getPublicOrigin(requestOrigin: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env value and fall back to request origin.
    }
  }
  return requestOrigin;
}

function sanitizeNextPath(raw: string | null, baseOrigin: string): string | null {
  if (!raw || !SAFE_RELATIVE_PATH.test(raw) || CONTROL_CHARS.test(raw)) {
    return null;
  }
  try {
    const resolved = new URL(raw, baseOrigin);
    if (resolved.origin !== baseOrigin) {
      return null;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const publicOrigin = getPublicOrigin(origin);
  const code = searchParams.get("code");
  const explicitNext = sanitizeNextPath(searchParams.get("next"), publicOrigin);

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Resolve the post-login destination: a validated relative ?next, else
      // the business picker, else onboarding.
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

      return NextResponse.redirect(`${publicOrigin}${next}`);
    }
  }

  return NextResponse.redirect(`${publicOrigin}/signin?error=auth_callback_error`);
}
