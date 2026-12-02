import "server-only";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { passwordCheckClient } from "@/lib/account-server";
import { deleteAccountWith } from "@/lib/account-delete-server";
import { deleteAccountMessage } from "@/lib/privacy";
import { createAdminClient } from "@/lib/supabase/admin";

// What the "Delete my account" form gets back: only an error. On success this phone is
// logged out and sent to "/?deleted=1" (which clears the phone's Klows data). If the
// details are removed but the login isn't yet, it goes to "/login?deleted=retry": logging in
// again finishes it.
export type DeleteAccountState = { error?: string };

export const DELETED_PATH = "/?deleted=1";
export const DELETE_RETRY_PATH = "/login?deleted=retry";

// Called by deleteMyAccount in both roles' actions.ts, after requireRole().
export async function runDeleteAccount(
  supabase: SupabaseClient,
  userId: string,
  password: unknown,
): Promise<DeleteAccountState> {
  let admin: SupabaseClient;
  try {
    admin = createAdminClient();
  } catch (err) {
    console.error("Account deletion is not set up:", err);
    return { error: deleteAccountMessage("NETWORK") };
  }

  const result = await deleteAccountWith(
    supabase,
    admin,
    () => passwordCheckClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!),
    userId,
    password,
  );
  if (!result.ok && result.code !== "NOT_FINISHED") {
    return { error: deleteAccountMessage(result.code) };
  }
  // Clears this phone's session cookies (the login may already be gone; that's fine).
  await supabase.auth.signOut({ scope: "local" });
  redirect(result.ok ? DELETED_PATH : DELETE_RETRY_PATH);
}
