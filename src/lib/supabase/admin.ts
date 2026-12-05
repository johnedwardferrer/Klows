import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { fetchWithTimeout } from "@/lib/timeout";
import { passwordCheckClient } from "@/lib/account-server";

// Step 18: a Supabase client with the SECRET key, which bypasses Row Level Security.
// Server only ("server-only" makes the build fail if a client component imports this).
// Used for exactly four things: delete_account() (only the service role may run it),
// deleting the login and the vendor's photos, (Step 15b) /api/push reading a
// notification and its user's push subscriptions, and (Step 20) checking a logged-in
// user's current password (createPasswordCheckClient). Never prefix the key with NEXT_PUBLIC_.
export function createAdminClient(): SupabaseClient {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set on the server.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithTimeout() },
  });
}

// Step 20: checks the current password for "Change password" and "Delete my account".
// With the secret key, Supabase Auth doesn't ask for a CAPTCHA token (the person is
// already logged in and the Server Action ran requireRole() first). Keeps no session.
export function createPasswordCheckClient(): SupabaseClient {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set on the server.");
  return passwordCheckClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, fetchWithTimeout());
}
