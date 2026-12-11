import { cache } from "react";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

export const getFileAccess = cache(async () => {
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

export function fileSignInUrl(path: string) {
  return `/?auth=login&returnTo=${encodeURIComponent(path)}`;
}

export function fileSignInRequired() {
  return NextResponse.json(
    { error: "Sign in to FOLE to access files." },
    { status: 401, headers: { "Cache-Control": "private, no-store" } }
  );
}
