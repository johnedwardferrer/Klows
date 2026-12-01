"use server";

import { requireRole } from "@/lib/auth/require-role";
import { changePasswordWith, passwordCheckClient, saveProfile } from "@/lib/account-server";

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
