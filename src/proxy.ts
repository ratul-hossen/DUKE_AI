import { NextResponse } from "next/server";
import { auth, isAdminSession } from "@/lib/auth";

/**
 * Next.js 16 proxy (the renamed middleware convention, Node.js runtime).
 * Protects every /admin page and /api/admin route.
 */
export default auth((req) => {
  const { pathname } = req.nextUrl;

  // Login page and the NextAuth callback endpoints stay public.
  if (pathname === "/admin/login" || pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  if (isAdminSession(req.auth)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/admin")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/admin/login", req.url);
  loginUrl.searchParams.set("callbackUrl", pathname);
  return NextResponse.redirect(loginUrl);
});

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
