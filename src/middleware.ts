import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  const session = await auth();
  const { pathname } = req.nextUrl;

  // Protect /admin/** and /api/admin/**
  const isAdminRoute = pathname.startsWith("/admin") || pathname.startsWith("/api/admin");
  // Allow login page and NextAuth API through
  const isPublic =
    pathname === "/admin/login" ||
    pathname.startsWith("/api/auth");

  if (isAdminRoute && !isPublic && !session) {
    const loginUrl = new URL("/admin/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
