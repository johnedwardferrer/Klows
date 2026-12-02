// Step 18: Privacy Notice, consent and account deletion (Data Privacy Act of 2012, RA 10173).
// Pure (no imports), so scripts/test-privacy.ts and test-auth.ts can test it with Node.

// The Privacy Notice version (its date). Change it when /privacy changes in a way people
// must agree to again: every account whose saved version differs sees the one-time
// "Review and accept the Privacy Notice" screen at its next visit.
export const PRIVACY_VERSION = "2026-12-02";

export const PRIVACY_CONTACT = {
  name: "Klows project team, CvSU Imus",
  email: "klows.thesis@gmail.com",
} as const;

// The sign-up checkbox's name and value.
export const PRIVACY_FIELD = "privacy";
export const PRIVACY_FIELD_VALUE = "agree";

export function agreedToPrivacy(value: unknown): boolean {
  return value === PRIVACY_FIELD_VALUE;
}

// True when this account still has to accept the current notice.
export function needsPrivacyConsent(savedVersion: unknown): boolean {
  return savedVersion !== PRIVACY_VERSION;
}

// Orders that block deleting an account (not completed, declined or cancelled yet).
export const ACTIVE_ORDER_STATUSES = [
  "pending",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

export const DELETE_CONFIRM_MAX_PASSWORD = 72;

// Error codes of the delete flow (database + server) as short messages.
export function deleteAccountMessage(code: string | null | undefined): string {
  switch (code) {
    case "ACTIVE_ORDERS":
      return "You have orders that aren't finished yet. Finish or cancel them first, then delete your account.";
    case "WRONG_PASSWORD":
      return "That password isn't right. Please try again.";
    case "PASSWORD_REQUIRED":
      return "Enter your password to delete your account.";
    case "CANNOT_DELETE_ADMIN":
      return "The admin account can't be deleted here.";
    case "USER_NOT_FOUND":
      return "We couldn't find your account. Please log in again.";
    case "NOT_FINISHED":
      return "Your details were removed, but we couldn't finish deleting your login. Please log in again to finish.";
    default:
      return "We couldn't delete your account. Check your connection and try again.";
  }
}

// sessionStorage: the id of the account being deleted on this phone (set on submit, read
// and removed by the page the server sends it to).
export const DELETING_KEY = "klows.deleting";

// The browser storage keys to remove from this phone after deleting an account: this
// account's own (cart, sound setting: "klows.<name>.v1.<user id>") and the phone-wide ones
// (location, chosen time, Browse filters). Another account's cart on a shared phone stays.
const USER_SUFFIX = /\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function klowsStorageKeys(keys: readonly string[], userId: string): string[] {
  return keys.filter(
    (k) => k.startsWith("klows.") && (k.endsWith(`.${userId}`) || !USER_SUFFIX.test(k)),
  );
}
