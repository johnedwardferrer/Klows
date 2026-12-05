// Account writes shared by the customer and vendor Server Actions (Step 13). No Next.js
// imports: each action passes in the signed-in user's Supabase client (after requireRole),
// and scripts/test-onboarding.ts calls these with plain supabase-js clients.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  checkAccount,
  checkPasswordChange,
  passwordMessage,
  type AccountField,
  type PasswordField,
} from "./account.ts";

export type AccountResult<K extends string> =
  | { ok: true }
  | { ok: false; message: string; errors?: Partial<Record<K, string>> };

const NETWORK = "We couldn't save that. Check your connection and try again.";

// "Your details": the caller's own profiles row. RLS (own row) and the column grant
// (full_name, phone, address only) decide; the role can never change here.
export async function saveProfile(
  supabase: SupabaseClient,
  userId: string,
  input: unknown,
): Promise<AccountResult<AccountField>> {
  const checked = checkAccount((input ?? {}) as Record<string, unknown>);
  if (!checked.ok) return { ok: false, message: "Check the fields marked in red.", errors: checked.errors };
  const { data, error } = await supabase.from("profiles").update(checked.value).eq("id", userId).select("id");
  if (error) {
    console.error("Updating the profile failed:", error.message);
    return { ok: false, message: NETWORK };
  }
  if (!data?.length) return { ok: false, message: "We couldn't find your account." };
  return { ok: true };
}

// A Supabase client that keeps no session anywhere (used only to check a password).
// Step 20: the app server passes the SECRET key (createPasswordCheckClient() in
// src/lib/supabase/admin.ts): with CAPTCHA on, Supabase Auth asks every other password
// login for a CAPTCHA token, and the person here is already logged in.
export function passwordCheckClient(url: string, key: string, fetchImpl?: typeof fetch): SupabaseClient {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
  });
}

// "Change password". The current password is checked on a separate client that keeps no
// session (so a wrong password never touches the user's own session), then the new
// password is set on the user's own session, so this phone stays logged in. If Supabase
// asks for a recent login first ("secure password change"), the own session logs in again
// with the (now checked) current password and tries once more.
export async function changePasswordWith(
  session: SupabaseClient,
  makeCheckClient: () => SupabaseClient,
  input: unknown,
): Promise<AccountResult<PasswordField>> {
  const checked = checkPasswordChange((input ?? {}) as Record<string, unknown>);
  if (!checked.ok) return { ok: false, message: "Check the fields marked in red.", errors: checked.errors };
  const { current, next } = checked.value;

  const { data: me, error: meError } = await session.auth.getUser();
  if (meError || !me.user?.email) return { ok: false, message: passwordMessage(undefined) };
  const email = me.user.email;

  const check = makeCheckClient();
  const { data: signIn, error: signInError } = await check.auth.signInWithPassword({ email, password: current });
  if (signInError || signIn.user?.id !== me.user.id) {
    const code = signInError?.code ?? "WRONG_PASSWORD";
    if (code === "invalid_credentials" || code === "WRONG_PASSWORD") {
      return { ok: false, message: passwordMessage(code), errors: { current: passwordMessage(code) } };
    }
    return { ok: false, message: passwordMessage(signInError?.status === 429 ? "TOO_MANY" : code) };
  }
  // Only that one extra session ends; the user's own session is untouched.
  await check.auth.signOut({ scope: "local" });

  let { error } = await session.auth.updateUser({ password: next });
  if (error?.code === "reauthentication_needed") {
    // A fresh login for the own session: made on the check client (no CAPTCHA token needed,
    // Step 20), then handed to the own session.
    const again = await makeCheckClient().auth.signInWithPassword({ email, password: current });
    if (!again.error && again.data.session) {
      const moved = await session.auth.setSession(again.data.session);
      if (!moved.error) ({ error } = await session.auth.updateUser({ password: next }));
    }
  }
  if (error) {
    if (error.code === "same_password" || error.code === "weak_password") {
      return { ok: false, message: passwordMessage(error.code), errors: { next: passwordMessage(error.code) } };
    }
    console.error("Changing the password failed:", error.code, error.message);
    return { ok: false, message: passwordMessage(error.code) };
  }
  return { ok: true };
}
