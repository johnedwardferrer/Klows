// Step 20: CAPTCHA (Cloudflare Turnstile through Supabase Auth's built-in CAPTCHA support).
// Pure (no imports), so scripts/test-auth.ts can test it with Node.
//
// The widget (src/components/auth/turnstile.tsx) puts its token in the form under
// CAPTCHA_FIELD; the auth Server Actions pass it to Supabase Auth as `captchaToken`, and
// Supabase checks it with Cloudflare (the secret key lives only in the Supabase dashboard).
// Each token works once, so the widget resets after every try.

export const CAPTCHA_FIELD = "cf-turnstile-response";

export const CAPTCHA_FAILED = "The security check didn't work. Try it again.";
export const CAPTCHA_LOAD_FAILED = "The security check couldn't load. Check your connection, then reload the page.";

// The token from the form, or undefined (no widget, or not finished yet).
export function captchaTokenFrom(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const token = value.trim();
  return token && token.length <= 4096 ? token : undefined;
}

// Supabase Auth's answer when the CAPTCHA token is missing, used or wrong.
export function isCaptchaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "captcha_failed" || /captcha/i.test(error.message ?? "");
}

// The widget's size: Turnstile's normal widget needs 300 px; a narrower box (a 360 px
// phone's form card) gets the compact one, so the page never scrolls sideways.
export function turnstileSize(width: number): "flexible" | "compact" {
  return width >= 300 ? "flexible" : "compact";
}

// --- Email confirmation ---

// The confirmation link (Supabase's "Confirm signup" email template) opens
// /confirm-email?token_hash=...&type=email. Only these values are accepted.
export function parseConfirmLink(tokenHash: unknown, type: unknown): { tokenHash: string } | null {
  if (typeof tokenHash !== "string" || !/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash)) return null;
  if (type !== "email" && type !== "signup") return null;
  return { tokenHash };
}

// The address the "Check your email" screen shows (kept in a short-lived cookie, never in
// the URL, so it isn't saved in logs or the browser history).
export const CHECK_EMAIL_COOKIE = "klows_check_email";
export const CHECK_EMAIL_MAX_AGE = 60 * 60;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}
