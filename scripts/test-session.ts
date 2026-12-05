// Step 20: test logins that work with Supabase Auth's CAPTCHA turned on.
//
// With CAPTCHA protection on, Supabase Auth asks every password login for a CAPTCHA token,
// and scripts can't solve one. Requests made with the SECRET key (the service role) are not
// asked, so testSignIn() logs in on a secret-key client and hands the user's session to the
// test's own client (publishable key), which then acts exactly as that user (RLS applies).
// It still checks the real password, so "wrong password" and "the new password works"
// tests keep meaning the same thing.
import { createClient, type AuthError, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";

const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (.env.local)`);
  return value;
}

type SignInResult =
  | { data: { user: User; session: Session }; error: null }
  | { data: { user: null; session: null }; error: AuthError };

export async function testSignIn(client: SupabaseClient, creds: { email: string; password: string }): Promise<SignInResult> {
  const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), noSession);
  const res = await service.auth.signInWithPassword(creds);
  if (res.error || !res.data.session) {
    return { data: { user: null, session: null }, error: res.error as AuthError };
  }
  const set = await client.auth.setSession({
    access_token: res.data.session.access_token,
    refresh_token: res.data.session.refresh_token,
  });
  if (set.error || !set.data.session || !set.data.user) {
    return { data: { user: null, session: null }, error: set.error as AuthError };
  }
  return { data: { user: set.data.user, session: set.data.session }, error: null };
}

// The login result for a session made by testSignIn(), for tests that need the raw session
// (test-auth.ts writes it into the app's login cookie).
export async function testSession(creds: { email: string; password: string }): Promise<Session> {
  const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), noSession);
  const res = await service.auth.signInWithPassword(creds);
  if (res.error || !res.data.session) throw new Error(`test login ${creds.email}: ${res.error?.message}`);
  return res.data.session;
}

// True when Supabase Auth's CAPTCHA protection is on: a password login with the
// publishable key and no token is refused for the CAPTCHA before the password is checked.
export async function captchaIsOn(): Promise<boolean> {
  const client = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), noSession);
  const { error } = await client.auth.signInWithPassword({
    email: `captcha-probe-${crypto.randomUUID().slice(0, 8)}@klows-probe.test`,
    password: "not-a-real-password",
  });
  if (!error) throw new Error("captcha probe: a made-up login worked");
  if (error.code === "captcha_failed" || /captcha/i.test(error.message)) return true;
  if (error.code === "invalid_credentials") return false;
  throw new Error(`captcha probe: unexpected answer ${error.code} ${error.message}`);
}

// True when new sign-ups must confirm their email (Supabase Auth's "Confirm email").
export async function emailConfirmIsOn(): Promise<boolean> {
  const res = await fetch(`${env("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/settings`, {
    headers: { apikey: env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") },
  });
  if (!res.ok) throw new Error(`auth settings: HTTP ${res.status}`);
  const settings = (await res.json()) as { mailer_autoconfirm?: boolean };
  return settings.mailer_autoconfirm === false;
}
