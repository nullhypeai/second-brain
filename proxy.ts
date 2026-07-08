import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, authToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const token = await authToken();
  if (!token) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (pathname === "/login") return NextResponse.next();
  // Cron routes authenticate themselves via CRON_SECRET.
  if (pathname.startsWith("/api/cron/")) return NextResponse.next();
  // The MCP endpoint authenticates itself via MCP_TOKEN bearer auth.
  if (pathname === "/api/mcp") return NextResponse.next();
  if (request.cookies.get(AUTH_COOKIE)?.value === token) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  // Preserve the destination (e.g. an Android share) across the login roundtrip.
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|webmanifest)$).*)",
  ],
};
