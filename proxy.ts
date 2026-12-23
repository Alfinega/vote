import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "./lib/auth";

async function getAdmin(req: NextRequest) {
  const token = req.cookies.get("admin_token")?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

// Public API endpoints that do not require an admin session:
// - admin login
// - voting booth (credential check + casting a ballot)
// - GET endpoints used by the public voting booth / live results screen
function isPublicApi(req: NextRequest, pathname: string) {
  if (pathname === "/api/auth/login" || pathname === "/api/auth/logout") return true;
  if (pathname === "/api/vote" || pathname === "/api/vote/check") return true;
  if (pathname === "/api/setup" || pathname === "/api/students") return false;
  if (pathname.startsWith("/api/students/")) return false;
  if (req.method === "GET") return true;
  return false;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (isPublicApi(req, pathname)) return NextResponse.next();

    const payload = await getAdmin(req);
    if (!payload) {
      const res = NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      res.cookies.delete("admin_token");
      return res;
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    const payload = await getAdmin(req);
    if (!payload) {
      const res = NextResponse.redirect(new URL("/admin/login", req.url));
      res.cookies.delete("admin_token");
      return res;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/:path*"],
};
