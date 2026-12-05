import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Run on every path except Next.js internals and static files, and (Step 15b) the
    // service worker, the web app manifest and /api/push (called by the database, which has
    // no session; the route checks its own shared secret).
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|sw\\.js$|manifest\\.webmanifest$|api/push$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
