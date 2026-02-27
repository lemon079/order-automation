import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";

export async function GET(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const origin = new URL(request.url).origin;

  if (!session) {
    return NextResponse.redirect(`${origin}/signin`);
  }

  // Attempt to find the user's organization
  const { data: orgMember } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", session.user.id)
    .limit(1)
    .single();

  if (orgMember?.organization_id) {
    return NextResponse.redirect(
      `${origin}/org/${orgMember.organization_id}/dashboard`,
    );
  }

  // If no org found, maybe redirect to an onboarding or create-org page
  // For now, fallback to root or a placeholder
  return NextResponse.redirect(`${origin}/`);
}
