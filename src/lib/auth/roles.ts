// Roles and route rules. Pure functions with no imports, so scripts/test-auth.ts can
// unit-test them directly. proxy.ts uses these for navigation only; Server Components and
// Server Actions check the role again (see require-role.ts), and RLS protects the data.

export const ROLES = ["customer", "vendor"] as const;
export type Role = (typeof ROLES)[number];

// Accepts exactly "customer" or "vendor". Anything else (missing, other text, wrong type)
// returns null. Never default to a role.
export function parseRole(value: unknown): Role | null {
  return value === "customer" || value === "vendor" ? value : null;
}

export function homeFor(role: Role): "/home" | "/vendor" {
  return role === "vendor" ? "/vendor" : "/home";
}

// Who is making the request:
// - anon: no valid session (none, expired, or tampered)
// - user: logged in with a valid role from the profiles table
// - unknown: logged in, but the role could not be read (no profile, bad value, query error)
export type Viewer =
  | { kind: "anon" }
  | { kind: "user"; userId: string; role: Role }
  | { kind: "unknown"; userId: string };

export const LOGIN_PATH = "/login";
export const ACCOUNT_ERROR_PATH = "/login?error=account";

const PUBLIC_PATHS = new Set(["/", "/login", "/signup"]);

export type Area = "public" | "vendor" | "customer";

export function areaFor(pathname: string): Area {
  if (PUBLIC_PATHS.has(pathname)) return "public";
  if (pathname === "/vendor" || pathname.startsWith("/vendor/")) return "vendor";
  // Everything else is a customer page (/home, /browse, /cart, /orders, /account, ...).
  return "customer";
}

// Where to send this viewer, or null to let the request through.
// Public pages never redirect a viewer whose role is unknown, so /login?error=account
// cannot loop.
export function redirectFor(pathname: string, viewer: Viewer): string | null {
  const area = areaFor(pathname);

  if (area === "public") {
    return viewer.kind === "user" ? homeFor(viewer.role) : null;
  }

  if (viewer.kind === "anon") return LOGIN_PATH;
  if (viewer.kind === "unknown") return ACCOUNT_ERROR_PATH;

  const allowed = area === "vendor" ? "vendor" : "customer";
  return viewer.role === allowed ? null : homeFor(viewer.role);
}
