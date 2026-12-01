// Account editing (Step 13, both roles): checks for "Your details" and "Change password".
// Pure (no imports), so scripts/test-onboarding.ts can test them. RLS and column grants
// (profiles: own row; only full_name, phone, address) are still the final word.

export type AccountInput = { full_name: string; phone: string; address: string };
export type AccountValues = { full_name: string; phone: string | null; address: string | null };
export type AccountField = keyof AccountInput;

export type PasswordInput = { current: string; next: string; confirm: string };
export type PasswordField = keyof PasswordInput;

type Errors<K extends string> = Partial<Record<K, string>>;
type Checked<T, K extends string> = { ok: true; value: T } | { ok: false; errors: Errors<K> };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Same limits as sign-up. No phone format check: numbers are stored as entered.
export function checkAccount(input: Partial<Record<AccountField, unknown>>): Checked<AccountValues, AccountField> {
  const errors: Errors<AccountField> = {};
  const full_name = str(input.full_name);
  const phone = str(input.phone);
  const address = str(input.address);
  if (!full_name) errors.full_name = "Enter your name.";
  else if (full_name.length > 100) errors.full_name = "Keep your name to 100 characters or fewer.";
  if (phone.length > 30) errors.phone = "Keep the number to 30 characters or fewer.";
  if (address.length > 200) errors.address = "Keep the address to 200 characters or fewer.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { full_name, phone: phone || null, address: address || null } };
}

// Passwords are not trimmed (spaces may be part of them). 6 to 72 characters, like sign-up.
export function checkPasswordChange(
  input: Partial<Record<PasswordField, unknown>>,
): Checked<{ current: string; next: string }, PasswordField> {
  const errors: Errors<PasswordField> = {};
  const current = typeof input.current === "string" ? input.current : "";
  const next = typeof input.next === "string" ? input.next : "";
  const confirm = typeof input.confirm === "string" ? input.confirm : "";
  if (!current) errors.current = "Enter your current password.";
  if (next.length < 6) errors.next = "Your new password needs at least 6 characters.";
  else if (next.length > 72) errors.next = "Your new password is too long (72 characters at most).";
  else if (current && next === current) errors.next = "Your new password must be different from the current one.";
  if (!errors.next && confirm !== next) errors.confirm = "The two new passwords don't match.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { current, next } };
}

// Supabase Auth error codes from a password change, as plain messages.
export function passwordMessage(code: string | undefined): string {
  switch (code) {
    case "invalid_credentials":
    case "WRONG_PASSWORD":
      return "Your current password is wrong.";
    case "same_password":
      return "Your new password must be different from the current one.";
    case "weak_password":
      return "Please choose a stronger password (at least 6 characters).";
    case "over_request_rate_limit":
    case "TOO_MANY":
      return "Too many tries. Wait a minute and try again.";
    default:
      return "We couldn't change your password. Check your connection and try again.";
  }
}
