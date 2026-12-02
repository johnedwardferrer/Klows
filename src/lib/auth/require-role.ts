import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNT_ERROR_PATH, CONSENT_PATH, LOGIN_PATH, SUSPENDED_PATH, homeFor, type Role } from "./roles";
import { getViewer } from "./viewer";

// Call at the top of every protected Server Component and Server Action. proxy.ts already
// redirects, but it is navigation only; this is the server-side check. Fails closed:
// no session, no profile, an invalid role, or a failed lookup never gets through.
// A suspended account (Step 17) is sent to /suspended (the database refuses its orders,
// messages, reviews and reports anyway).
// cache(): a layout and its page share one lookup per request (Server Components only;
// Server Actions always run the check fresh).
export const requireRole = cache(async function requireRole(role: Role) {
  const supabase = await createClient();
  const viewer = await getViewer(supabase);

  if (viewer.kind === "anon") redirect(LOGIN_PATH);
  if (viewer.kind === "unknown") redirect(ACCOUNT_ERROR_PATH);
  if (viewer.suspended) redirect(SUSPENDED_PATH);
  // Step 18: the current Privacy Notice must be accepted before using the app.
  if (viewer.needsConsent) redirect(CONSENT_PATH);
  if (viewer.role !== role) redirect(homeFor(viewer.role));

  return { supabase, userId: viewer.userId, role: viewer.role };
});
