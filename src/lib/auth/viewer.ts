import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" so scripts/test-auth.ts can import this file directly with Node.
import { parseRole, type Role, type Viewer } from "./roles.ts";

// Reads the role from the profiles table (users cannot change it), never from
// user_metadata (users can edit that). Returns null when the profile is missing, the
// value is not a valid role, or the query fails or throws. Callers must treat null as
// "no access".
export async function fetchRole(
  supabase: SupabaseClient,
  userId: string,
): Promise<Role | null> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error("Role lookup failed:", error.message);
      return null;
    }
    return parseRole(data?.role);
  } catch (err) {
    console.error("Role lookup failed:", err);
    return null;
  }
}

// Works out who is making the request. getClaims() verifies the JWT (and refreshes an
// expired session when called from the proxy). Any auth failure means "anon".
export async function getViewer(supabase: SupabaseClient): Promise<Viewer> {
  let userId: unknown;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) return { kind: "anon" };
    userId = data?.claims?.sub;
  } catch (err) {
    console.error("Session check failed:", err);
    return { kind: "anon" };
  }
  if (typeof userId !== "string" || !userId) return { kind: "anon" };

  const role = await fetchRole(supabase, userId);
  return role ? { kind: "user", userId, role } : { kind: "unknown", userId };
}
