import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { redirectFor } from "@/lib/auth/roles";
import { getViewer } from "@/lib/auth/viewer";
import { fetchWithTimeout } from "@/lib/timeout";

// Refreshes the Supabase auth session on every request (called from src/proxy.ts) and
// sends people to the right pages for their role. This is navigation only: pages and
// Server Actions check the role again, and RLS protects the data.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      // Gives up after 10 s instead of holding the request (src/lib/timeout.ts).
      global: { fetch: fetchWithTimeout() },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
          // Responses that set auth cookies must never be cached.
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getViewer(): its getClaims() call
  // is what refreshes an expired session.
  const viewer = await getViewer(supabase);

  const target = redirectFor(request.nextUrl.pathname, viewer);
  if (!target) {
    // Always return supabaseResponse. A new response would not carry the refreshed
    // cookies, and the user would be signed out on the next request.
    return supabaseResponse;
  }

  // A redirect must carry the same refreshed cookies and no-cache headers.
  const redirect = NextResponse.redirect(new URL(target, request.url));
  supabaseResponse.cookies.getAll().forEach((cookie) =>
    redirect.cookies.set(cookie),
  );
  // (Only the cache headers: the others on supabaseResponse are Next.js internals.)
  for (const key of ["cache-control", "expires", "pragma"]) {
    const value = supabaseResponse.headers.get(key);
    if (value) redirect.headers.set(key, value);
  }
  return redirect;
}
