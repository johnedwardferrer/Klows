"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { CHECK_EMAIL_PATH, CONSENT_PATH, SUSPENDED_PATH, homeFor, parseSignupRole } from "@/lib/auth/roles";
import { fetchAccount, fetchRole, getViewer } from "@/lib/auth/viewer";
import { finishAccountDeletion } from "@/lib/account-delete-server";
import { PRIVACY_FIELD, PRIVACY_VERSION, agreedToPrivacy } from "@/lib/privacy";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CAPTCHA_FAILED,
  CAPTCHA_FIELD,
  CHECK_EMAIL_COOKIE,
  CHECK_EMAIL_MAX_AGE,
  captchaTokenFrom,
  cleanEmail,
  isCaptchaError,
  parseConfirmLink,
} from "@/lib/captcha";

export type AuthFormState = {
  error?: string;
  notice?: string;
  // Step 20: the login failed because the email isn't confirmed yet ("Send the link again").
  unconfirmed?: boolean;
  // Typed values, sent back so the form keeps them after an error (never the password).
  values?: { email?: string; full_name?: string; phone?: string; role?: string; privacy?: boolean };
};

const ACCOUNT_PROBLEM =
  "We couldn't load your account. Please try again in a moment.";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

// Password is not trimmed: spaces may be part of it.
function password(formData: FormData): string {
  const value = formData.get("password");
  return typeof value === "string" ? value : "";
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Turns Supabase Auth errors into short, plain messages.
function authMessage(error: { code?: string; message: string; status?: number }): string {
  // Step 20: the CAPTCHA token was missing, used already or wrong.
  if (isCaptchaError(error)) return CAPTCHA_FAILED;
  switch (error.code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_not_confirmed":
      return "Please confirm your email first. Tap the link in the email we sent you.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Log in instead.";
    case "weak_password":
      return "Please choose a stronger password (at least 6 characters).";
    case "email_address_invalid":
      return "Please enter a valid email address.";
    case "signup_disabled":
      return "Sign-up is turned off right now.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many tries. Wait a minute and try again.";
  }
  if (error.status === 429) return "Too many tries. Wait a minute and try again.";
  console.error("Auth error:", error.code, error.message);
  return "Something went wrong. Please try again.";
}

export async function login(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = text(formData, "email");
  const pw = password(formData);
  const values = { email };

  if (!email || !pw) {
    return { error: "Enter your email and password.", values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: pw,
    options: { captchaToken: captchaTokenFrom(formData.get(CAPTCHA_FIELD)) },
  });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      await rememberCheckEmail(email);
      return { error: authMessage(error), values, unconfirmed: true };
    }
    return { error: error ? authMessage(error) : ACCOUNT_PROBLEM, values };
  }
  return finishLogin(supabase, data.user.id, values);
}

// After a password login or a confirmed email (Step 20): the same rules for both.
async function finishLogin(
  supabase: SupabaseClient,
  userId: string,
  values: AuthFormState["values"],
): Promise<AuthFormState> {
  // Fail closed: no valid role in profiles means no session.
  const account = await fetchAccount(supabase, userId);
  if (!account) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: ACCOUNT_PROBLEM, values };
  }

  // Step 18: a deleted account whose login is still there (its deletion stopped half-way).
  // The person just proved the password, so finish it: photos, then the login.
  if (account.deleted) {
    let finished = false;
    try {
      finished = await finishAccountDeletion(createAdminClient(), userId);
    } catch (err) {
      console.error("Finishing an account deletion failed:", err);
    }
    await supabase.auth.signOut({ scope: "local" });
    return {
      error: finished
        ? "This account was deleted."
        : "This account was deleted, but we couldn't finish removing the login. Please try again in a moment.",
      values,
    };
  }

  // Step 17: a suspended account logs in, but sees only "Your account is suspended".
  // Step 18: an account that hasn't agreed to the current Privacy Notice sees that first.
  if (account.suspended) redirect(SUSPENDED_PATH);
  redirect(account.needsConsent ? CONSENT_PATH : homeFor(account.role));
}

export async function signup(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const fullName = text(formData, "full_name");
  const phone = text(formData, "phone");
  const email = text(formData, "email");
  const pw = password(formData);
  // Never trust the role from the browser: only exactly "customer" or "vendor"
  // (not trimmed, no case changes; never "admin").
  const role = parseSignupRole(formData.get("role"));
  const agreed = agreedToPrivacy(formData.get(PRIVACY_FIELD));
  const values = { email, full_name: fullName, phone, role: role ?? undefined, privacy: agreed };

  if (!role) return { error: "Choose how you'll use Klows.", values };
  if (!fullName) return { error: "Enter your name.", values };
  if (fullName.length > 100) return { error: "Your name is too long.", values };
  if (!phone) return { error: "Enter your phone number.", values };
  if (phone.length > 30) return { error: "Your phone number is too long.", values };
  if (!EMAIL_PATTERN.test(email)) {
    return { error: "Please enter a valid email address.", values };
  }
  if (pw.length < 6) {
    return { error: "Your password needs at least 6 characters.", values };
  }
  if (pw.length > 72) {
    return { error: "Your password is too long (72 characters at most).", values };
  }
  // Step 18: the unticked, required "I agree to the Privacy Notice" checkbox.
  if (!agreed) {
    return { error: "Please agree to the Privacy Notice to create an account.", values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: pw,
    // The sign-up trigger copies these into profiles (privacy_version = the notice the person
    // agreed to; it saves the consent time).
    options: {
      data: { role, full_name: fullName, phone, privacy_version: PRIVACY_VERSION },
      captchaToken: captchaTokenFrom(formData.get(CAPTCHA_FIELD)),
    },
  });
  if (error) return { error: authMessage(error), values };

  if (!data.session || !data.user) {
    // Step 20: email confirmation is on (Supabase Auth settings): "Check your email".
    await rememberCheckEmail(email);
    redirect(CHECK_EMAIL_PATH);
  }

  // The profiles row is the source of truth for the role, not the form.
  const savedRole = await fetchRole(supabase, data.user.id);
  if (!savedRole) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: ACCOUNT_PROBLEM, values };
  }

  redirect(homeFor(savedRole));
}

// Step 18: the one-time "Review and accept the Privacy Notice" screen.
export async function acceptPrivacy(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  if (!agreedToPrivacy(formData.get(PRIVACY_FIELD))) {
    return { error: "Tick the box to agree to the Privacy Notice, or log out." };
  }
  const supabase = await createClient();
  const viewer = await getViewer(supabase);
  if (viewer.kind !== "user") redirect("/login");
  const { error } = await supabase.rpc("accept_privacy_notice", { p_version: PRIVACY_VERSION });
  if (error) {
    console.error("Saving consent failed:", error.message);
    return { error: "We couldn't save that. Check your connection and try again." };
  }
  redirect(viewer.suspended ? SUSPENDED_PATH : homeFor(viewer.role));
}

// --- Step 20: email confirmation ---

// The address for the "Check your email" screen: a short-lived cookie, never the URL.
async function rememberCheckEmail(email: string) {
  (await cookies()).set(CHECK_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CHECK_EMAIL_MAX_AGE,
  });
}

// "Send the link again" on the "Check your email" screen. Supabase answers the same way
// for an unknown or already confirmed address, so this never tells whether an account exists.
export async function resendConfirmation(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = cleanEmail(formData.get("email"));
  const values = { email: text(formData, "email") };
  if (!email) return { error: "Please enter a valid email address.", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { captchaToken: captchaTokenFrom(formData.get(CAPTCHA_FIELD)) },
  });
  if (error) return { error: authMessage(error), values };
  await rememberCheckEmail(email);
  return {
    notice: `We sent a new link to ${email}. It can take a minute; check your spam folder too.`,
    values,
  };
}

// "Confirm my email" on /confirm-email (the link in the email). A button, not the page
// load, uses the one-time link: some mail apps open links by themselves to scan them.
export async function confirmEmail(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const link = parseConfirmLink(formData.get("token_hash"), formData.get("type"));
  if (!link) return { error: CONFIRM_FAILED };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type: "email", token_hash: link.tokenHash });
  if (error || !data.user) {
    if (error && !["otp_expired", "otp_disabled"].includes(error.code ?? "") && error.status !== 403) {
      console.error("Confirming the email failed:", error.code, error.message);
    }
    return { error: error?.status === 429 ? authMessage(error) : CONFIRM_FAILED };
  }
  (await cookies()).delete(CHECK_EMAIL_COOKIE);
  return finishLogin(supabase, data.user.id, {});
}

const CONFIRM_FAILED =
  "This link has expired or was already used. If you already confirmed your email, just log in. Otherwise, send yourself a new link.";

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
