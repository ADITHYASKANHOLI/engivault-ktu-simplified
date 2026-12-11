import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { getFileAccess, fileSignInRequired, fileSignInUrl } from "@/lib/auth/file-access";

// Only the login shell, informational pages and authentication endpoints are public.
// New content routes and files placed in public/ require a session by default.
const guestPaths = new Set([
  "/", "/about", "/contact", "/api/contact", "/api/health", "/admin/login",
  "/api/admin/login", "/api/admin/verify-code", "/api/admin/logout",
  "/api/auth/student/login", "/api/auth/student/signup", "/api/auth/student/logout",
  "/api/auth/student/me", "/favicon.ico", "/icon.png", "/branding/fole-logo.png",
  "/branding/fole-emblem.png",
]);

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (guestPaths.has(pathname)) return NextResponse.next();
  const headers = { "Cache-Control": "private, no-store" };
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!(await getAdminSession())) {
      const login = new URL("/admin/login", request.url);
      login.searchParams.set("redirect", pathname + search);
      return NextResponse.redirect(login, { headers });
    }
  } else if (!(await getFileAccess())) {
    if (pathname.startsWith("/api/") || pathname.split("/").pop()?.includes(".")) {
      return fileSignInRequired();
    }
    return NextResponse.redirect(new URL(fileSignInUrl(pathname + search), request.url), { headers });
  }
  return NextResponse.next({ headers });
}

export const config = {
  matcher: ["/((?!_next/static/|_next/webpack-hmr$).*)"],
};
