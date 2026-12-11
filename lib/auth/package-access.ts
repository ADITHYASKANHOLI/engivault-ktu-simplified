import { cache } from "react";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export const getPackageAccess = cache(async () => {
  if (await getAdminSession()) return "admin";
  if (!isSupabaseConfigured()) return null;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    return !error && data.user && !data.user.is_anonymous ? "student" : null;
  } catch {
    return null;
  }
});

export function packageSignInUrl(path: string) {
  return `/?auth=login&returnTo=${encodeURIComponent(path)}`;
}

export function packageSignInRequired() {
  return NextResponse.json(
    { error: "Sign in to FOLE to access study packages." },
    { status: 401, headers: { "Cache-Control": "private, no-store" } }
  );
}
