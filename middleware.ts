import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Production hosts where the public site is waitlist-only. Other hosts (e.g. dev.uveraa.com, localhost) are unchanged. */
const WAITLIST_ONLY_HOSTS = new Set(["uveraa.com", "www.uveraa.com"]);

function allowThrough(pathname: string): boolean {
  if (pathname.startsWith("/api")) return true;
  /** Admin app (same build as main site; auth handled in admin layout). */
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
  /** Doctor app */
  if (pathname === "/doctor" || pathname.startsWith("/doctor/")) return true;
  if (pathname.startsWith("/_next")) return true;
  if (pathname.startsWith("/_vercel")) return true;
  if (/\.(ico|png|jpg|jpeg|gif|webp|svg|css|js|woff2?|txt|xml|json|webmanifest)$/i.test(pathname)) {
    return true;
  }
  return false;
}

export function middleware(request: NextRequest) {
  const rawHost = request.headers.get("host") ?? "";
  const host = rawHost.split(":")[0]?.toLowerCase() ?? "";

  if (!WAITLIST_ONLY_HOSTS.has(host)) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (allowThrough(pathname)) {
    return NextResponse.next();
  }

  if (
    pathname === "/waitlist" ||
    pathname.startsWith("/waitlist/") ||
    pathname === "/waitlist-v2" ||
    pathname.startsWith("/waitlist-v2/")
  ) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/waitlist";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    /*
     * Run on all paths except Next internals and typical static files (matcher still runs for HTML routes).
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
