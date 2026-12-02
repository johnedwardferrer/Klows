// Roles and route rules. Pure functions with no imports, so scripts/test-auth.ts can
// unit-test them directly. proxy.ts uses these for navigation only; Server Components and
// Server Actions check the role again (see require-role.ts), and RLS protects the data.

export const ROLES = ["customer", "vendor", "admin"] as const;
export type Role = (typeof ROLES)[number];

// The roles someone can pick at sign-up. Never "admin": that is set only by the seed
// script or SQL (Step 17).
export type SignupRole = "customer" | "vendor";

// A role read from profiles.role: exactly "customer", "vendor" or "admin". Anything else
// (missing, other text, wrong type) returns null. Never default to a role.
export function parseRole(value: unknown): Role | null {
  return value === "customer" || value === "vendor" || value === "admin" ? value : null;
}

// The sign-up form's role: exactly "customer" or "vendor" (not "admin").
export function parseSignupRole(value: unknown): SignupRole | null {
  return value === "customer" || value === "vendor" ? value : null;
}

export function homeFor(role: Role): "/home" | "/vendor" | "/admin" {
  if (role === "vendor") return "/vendor";
  if (role === "admin") return "/admin";
  return "/home";
}

// Who is making the request:
// - anon: no valid session (none, expired, or tampered)
// - user: logged in with a valid role from the profiles table (suspended = Step 17)
// - unknown: logged in, but the role could not be read (no profile, bad value, query error)
export type Viewer =
  | { kind: "anon" }
  | { kind: "user"; userId: string; role: Role; suspended?: boolean }
  | { kind: "unknown"; userId: string };

export const LOGIN_PATH = "/login";
export const ACCOUNT_ERROR_PATH = "/login?error=account";
// Step 17: a suspended account sees only this page (and can log out).
export const SUSPENDED_PATH = "/suspended";

const PUBLIC_PATHS = new Set(["/", "/login", "/signup"]);

export type Area = "public" | "suspended" | "vendor" | "admin" | "customer";

function under(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function areaFor(pathname: string): Area {
  if (PUBLIC_PATHS.has(pathname)) return "public";
  if (pathname === SUSPENDED_PATH) return "suspended";
  if (under(pathname, "/vendor")) return "vendor";
  if (under(pathname, "/admin")) return "admin";
  // Everything else is a customer page (/home, /browse, /cart, /orders, /account, ...).
  return "customer";
}

// Where to send this viewer, or null to let the request through.
// Public pages never redirect a viewer whose role is unknown, so /login?error=account
// cannot loop.
export function redirectFor(pathname: string, viewer: Viewer): string | null {
  const area = areaFor(pathname);

  // A suspended account goes to /suspended from everywhere, and only it may stay there.
  if (viewer.kind === "user" && viewer.suspended) {
    return area === "suspended" ? null : SUSPENDED_PATH;
  }

  if (area === "public") {
    return viewer.kind === "user" ? homeFor(viewer.role) : null;
  }

  if (viewer.kind === "anon") return LOGIN_PATH;
  if (viewer.kind === "unknown") return ACCOUNT_ERROR_PATH;

  if (area === "suspended") return homeFor(viewer.role);
  return viewer.role === area ? null : homeFor(viewer.role);
}
