import { NextResponse, type NextRequest } from "next/server";

/**
 * Signing out always lands on the login page with a real HTTP redirect,
 * independent of client-side JavaScript.
 */
export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === "/log-out") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/log-out"],
};
