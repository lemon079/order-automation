import { createClient as createServerClient } from "@repo/shared/supabase/server";
import { NextResponse } from "next/server";
import { friendlyError } from "@/lib/errors";

export async function POST(request: Request) {
  const supabase = await createServerClient();

  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("[signout] Failed to sign out:", error.message);
    return NextResponse.json({ error: friendlyError(error.message) }, { status: 500 });
  }

  return NextResponse.redirect(new URL("/signin", request.url), { status: 303 });
}
