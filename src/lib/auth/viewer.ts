import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" so scripts/test-auth.ts can import this file directly with Node.
import { parseRole, type Role, type Viewer } from "./roles.ts";

export type Account = { role: Role; suspended: boolean };

// Reads the role (and, Step 17, whether the account is suspended) from the profiles table
// (users cannot change either), never from user_metadata (users can edit that). Returns
// null when the profile is missing, the value is not a valid role, or the query fails or
// throws. Callers must treat null as "no access".
export async function fetchAccount(
  supabase: SupabaseClient,
  userId: string,
): Promise<Account | null> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role, suspended_at")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error("Role lookup failed:", error.message);
      return null;
    }
    const role = parseRole(data?.role);
    return role ? { role, suspended: data?.suspended_at != null } : null;
  } catch (err) {
    console.error("Role lookup failed:", err);
    return null;
  }
}

export async function fetchRole(supabase: SupabaseClient, userId: string): Promise<Role | null> {
  return (await fetchAccount(supabase, userId))?.role ?? null;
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

  const account = await fetchAccount(supabase, userId);
  return account
    ? { kind: "user", userId, role: account.role, suspended: account.suspended }
    : { kind: "unknown", userId };
}
