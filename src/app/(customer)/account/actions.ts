"use server";

import { requireRole } from "@/lib/auth/require-role";
import { changePasswordWith, passwordCheckClient, saveProfile } from "@/lib/account-server";
import { runDeleteAccount, type DeleteAccountState } from "@/lib/account-delete-action";

// Customer account (Step 13). The vendor side has the same two actions in
// src/app/vendor/actions.ts; both run with the user's own session, so RLS decides.

export async function saveAccount(input: unknown) {
  const { supabase, userId } = await requireRole("customer");
  return saveProfile(supabase, userId, input);
}

export async function changePassword(input: unknown) {
  const { supabase } = await requireRole("customer");
  return changePasswordWith(
    supabase,
    () => passwordCheckClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!),
    input,
  );
}

// Step 18: "Delete my account" (password checked on the server; src/lib/account-delete-action.ts).
export async function deleteMyAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const { supabase, userId } = await requireRole("customer");
  return runDeleteAccount(supabase, userId, formData.get("password"));
}
