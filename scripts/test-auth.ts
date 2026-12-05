// Login, sign-up and role-routing test. Run with: npm run test:auth
//
// Part 1 (unit): parseRole, the redirect rules, and getViewer with fake Supabase clients
//   (role query errors/throws, missing profile, invalid role, bad session).
// Part 2 (integration): real HTTP requests to a running app (AUTH_TEST_URL, default
//   http://localhost:3000; start it with `npm run dev` first). Posts the real login,
//   sign-up and logout forms, like a browser without JavaScript.
//   Creates throwaway users (@klows-authtest.test) and deletes them afterwards.
//   SUPABASE_SECRET_KEY is used only here, for setup and cleanup.
// Step 20: works with Supabase Auth's CAPTCHA and "Confirm email" on or off (it checks
//   which, and says so). With CAPTCHA on, a script can't post the login form (no token), so
//   it logs in by writing the app's login cookie itself (testSession) and lets proxy.ts
//   send it on; the checks that only the login action can show are SKIPPED, and new checks
//   make sure the forms refuse a missing token. The email confirmation link is tested with
//   links made by the admin API (no email is sent). AUTH_TEST_LOGIN=cookie uses the cookie
//   login even with CAPTCHA off (to check that path before turning CAPTCHA on).

import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { captchaIsOn, emailConfirmIsOn, testSession, testSignIn } from "./test-session.ts";
import { CHECK_EMAIL_PATH, CONFIRM_EMAIL_PATH, areaFor, parseRole, parseSignupRole, redirectFor, type Viewer } from "../src/lib/auth/roles.ts";
import {
  CAPTCHA_FAILED,
  CHECK_EMAIL_COOKIE,
  captchaTokenFrom,
  cleanEmail,
  isCaptchaError,
  parseConfirmLink,
  turnstileSize,
} from "../src/lib/captcha.ts";
import { getViewer } from "../src/lib/auth/viewer.ts";
import { PRIVACY_VERSION } from "../src/lib/privacy.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const BASE = (process.env.AUTH_TEST_URL ?? "http://localhost:3000").replace(/\/$/, "");

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-authtest.test";
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);

let passed = 0;
let failed = 0;
let skipped = 0;
// Step 20: Supabase Auth settings, read at the start of the integration tests.
let CAPTCHA = false;
let CONFIRM = false;
// Log in by cookie instead of the login form: needed with CAPTCHA on, or asked for.
let COOKIE_LOGIN = false;

function skip(name: string, why: string) {
  skipped++;
  console.log(`  SKIP  ${name} (${why})`);
}

function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}`, detail ?? "");
  }
}

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function unitTests() {
  console.log("\nparseRole");
  check("accepts customer", parseRole("customer") === "customer");
  check("accepts vendor", parseRole("vendor") === "vendor");
  check("accepts admin (Step 17, read from profiles only)", parseRole("admin") === "admin");
  for (const bad of ["Admin", "Vendor", " vendor", "vendor ", "", null, undefined, 1, {}, ["vendor"]]) {
    check(`rejects ${JSON.stringify(bad) ?? "undefined"}`, parseRole(bad) === null);
  }
  console.log("\nparseSignupRole (the sign-up form)");
  check("customer and vendor", parseSignupRole("customer") === "customer" && parseSignupRole("vendor") === "vendor");
  check("never admin", parseSignupRole("admin") === null && parseSignupRole("Admin") === null);

  console.log("\nredirect rules");
  const anon: Viewer = { kind: "anon" };
  const unknown: Viewer = { kind: "unknown", userId: "u" };
  const customer: Viewer = { kind: "user", userId: "u", role: "customer" };
  const vendor: Viewer = { kind: "user", userId: "u", role: "vendor" };
  const adminV: Viewer = { kind: "user", userId: "u", role: "admin" };
  const suspendedC: Viewer = { kind: "user", userId: "u", role: "customer", suspended: true };
  const suspendedV: Viewer = { kind: "user", userId: "u", role: "vendor", suspended: true };
  // Step 18: hasn't agreed to the current Privacy Notice yet.
  const consentC: Viewer = { kind: "user", userId: "u", role: "customer", needsConsent: true };
  const consentV: Viewer = { kind: "user", userId: "u", role: "vendor", needsConsent: true };
  const consentA: Viewer = { kind: "user", userId: "u", role: "admin", needsConsent: true };
  const consentS: Viewer = { kind: "user", userId: "u", role: "customer", suspended: true, needsConsent: true };

  const table: [string, Viewer, string | null][] = [
    // Step 18: the Privacy Notice is open to everyone; the consent screen comes first.
    ["/privacy", anon, null],
    ["/privacy", unknown, null],
    ["/privacy", customer, null],
    ["/privacy", vendor, null],
    ["/privacy", adminV, null],
    ["/privacy", suspendedC, null],
    ["/privacy", consentC, null],
    // Step 19: photo credits, open to everyone like the Privacy Notice.
    ["/credits", anon, null],
    ["/credits", unknown, null],
    ["/credits", customer, null],
    ["/credits", vendor, null],
    ["/credits", adminV, null],
    ["/credits", suspendedC, null],
    ["/credits", consentC, null],
    ["/credits/x", customer, null], // only the page itself is open; this is a customer URL (404)
    ["/home", consentC, "/consent"],
    ["/orders/1001", consentC, "/consent"],
    ["/account/delete", consentC, "/consent"],
    ["/", consentC, "/consent"],
    ["/login", consentC, "/consent"],
    ["/consent", consentC, null],
    ["/vendor", consentV, "/consent"],
    ["/home", consentV, "/consent"],
    ["/consent", consentV, null],
    ["/admin", consentA, "/consent"],
    ["/consent", consentA, null],
    ["/home", consentS, "/suspended"], // suspended first
    ["/suspended", consentS, null],
    ["/consent", customer, "/home"],
    ["/consent", vendor, "/vendor"],
    ["/consent", adminV, "/admin"],
    ["/consent", anon, "/login"],
    ["/consent", unknown, "/login?error=account"],
    ["/account/delete", customer, null],
    ["/vendor/account/delete", vendor, null],
    ["/account/delete", vendor, "/vendor"],
    ["/vendor/account/delete", customer, "/home"],
    ["/account/delete", anon, "/login"],

    // Step 17: the admin area and suspended accounts.
    ["/admin", adminV, null],
    ["/admin/reports/5", adminV, null],
    ["/", adminV, "/admin"],
    ["/login", adminV, "/admin"],
    ["/home", adminV, "/admin"],
    ["/store/x", adminV, "/admin"],
    ["/vendor", adminV, "/admin"],
    ["/suspended", adminV, "/admin"],
    ["/admin", customer, "/home"],
    ["/admin/reports/5", vendor, "/vendor"],
    ["/admin", anon, "/login"],
    ["/admin", unknown, "/login?error=account"],
    ["/adminx", customer, null], // not an admin page
    ["/home", suspendedC, "/suspended"],
    ["/orders/1001", suspendedC, "/suspended"],
    ["/", suspendedC, "/suspended"],
    ["/login", suspendedC, "/suspended"],
    ["/suspended", suspendedC, null],
    ["/vendor", suspendedV, "/suspended"],
    ["/home", suspendedV, "/suspended"],
    ["/suspended", suspendedV, null],
    ["/suspended", customer, "/home"],
    ["/suspended", vendor, "/vendor"],
    ["/suspended", anon, "/login"],
    ["/suspended", unknown, "/login?error=account"],

    ["/", anon, null],
    ["/login", anon, null],
    ["/signup", anon, null],
    ["/home", anon, "/login"],
    ["/orders/1001", anon, "/login"],
    ["/vendor", anon, "/login"],
    ["/vendor/orders", anon, "/login"],

    ["/", customer, "/home"],
    ["/login", customer, "/home"],
    ["/signup", customer, "/home"],
    ["/home", customer, null],
    ["/browse", customer, null],
    ["/store/00000000-0000-0000-0000-000000000000", customer, null],
    ["/product/00000000-0000-0000-0000-000000000000", customer, null],
    ["/account", customer, null],
    ["/vendor", customer, "/home"],
    ["/vendor/products", customer, "/home"],
    ["/vendorx", customer, null], // not a vendor page

    ["/", vendor, "/vendor"],
    ["/login", vendor, "/vendor"],
    ["/home", vendor, "/vendor"],
    ["/cart", vendor, "/vendor"],
    ["/browse", vendor, "/vendor"],
    ["/store/00000000-0000-0000-0000-000000000000", vendor, "/vendor"],
    ["/product/00000000-0000-0000-0000-000000000000", vendor, "/vendor"],
    ["/store/x", anon, "/login"],
    ["/vendor", vendor, null],
    ["/vendor/orders", vendor, null],
    ["/vendor/orders/1001", vendor, null],
    ["/vendor/products/new", vendor, null],
    ["/vendor/store", vendor, null],
    ["/vendor/store", customer, "/home"],
    ["/vendor/orders/1001", anon, "/login"],

    // Logged in, role unknown: blocked everywhere protected, public pages stay open.
    ["/", unknown, null],
    ["/login", unknown, null],
    ["/signup", unknown, null],
    ["/home", unknown, "/login?error=account"],
    ["/vendor", unknown, "/login?error=account"],
  ];
  for (const [path, viewer, expected] of table) {
    const label =
      viewer.kind === "user"
        ? `${viewer.suspended ? "suspended " : ""}${viewer.needsConsent ? "not-agreed " : ""}${viewer.role}`
        : viewer.kind;
    const got = redirectFor(path, viewer);
    check(`${label} ${path} -> ${expected ?? "allowed"}`, got === expected, got);
  }

  // No redirect loops: following redirects always ends within 1 hop.
  const paths = ["/", "/login", "/signup", "/home", "/browse", "/vendor", "/vendor/orders", "/admin", "/suspended", "/privacy", "/credits", "/consent"];
  let loops = 0;
  for (const viewer of [anon, unknown, customer, vendor, adminV, suspendedC, suspendedV, consentC, consentV, consentA, consentS]) {
    for (const start of paths) {
      const first = redirectFor(start, viewer);
      if (first && redirectFor(new URL(first, "http://x").pathname, viewer) !== null) loops++;
    }
  }
  check("no redirect chains or loops for any viewer", loops === 0, loops);
}

// A fake Supabase client: just enough for getViewer().
function fakeClient(opts: {
  claims?: () => Promise<unknown>;
  profile?: () => Promise<unknown>;
}): SupabaseClient {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: opts.profile ?? (async () => ({ data: null, error: null })),
  };
  return {
    auth: { getClaims: opts.claims ?? (async () => ({ data: { claims: { sub: "user-1" } }, error: null })) },
    from: () => query,
  } as unknown as SupabaseClient;
}

// Step 20: src/lib/captcha.ts and the two new pages' routing.
function captchaUnitTests() {
  console.log("\nCAPTCHA and email confirmation rules (Step 20)");
  check("captchaTokenFrom: a token", captchaTokenFrom(" abc.def ") === "abc.def");
  check("captchaTokenFrom: none, empty, not text, too long", [undefined, "", "  ", 42, "x".repeat(4097)].every((v) => captchaTokenFrom(v) === undefined));
  check("isCaptchaError: Supabase's captcha_failed", isCaptchaError({ code: "captcha_failed", message: "captcha protection: request disallowed (no captcha response)" }));
  check("isCaptchaError: other errors aren't", !isCaptchaError({ code: "invalid_credentials", message: "Invalid login credentials" }) && !isCaptchaError(null));
  check("turnstileSize: 300 px or more = flexible, less = compact (360 px phone card)", turnstileSize(300) === "flexible" && turnstileSize(288) === "compact");
  check("parseConfirmLink: a token hash with type email or signup", parseConfirmLink("a1b2c3d4e5f6a7b8c9d0", "email")?.tokenHash === "a1b2c3d4e5f6a7b8c9d0" && !!parseConfirmLink("pkce_0123456789abcdef", "signup"));
  check(
    "parseConfirmLink: refuses short, odd characters, other types, missing",
    [["short", "email"], ["abc<script>defghij", "email"], ["a1b2c3d4e5f6a7b8c9d0", "recovery"], ["a1b2c3d4e5f6a7b8c9d0", undefined], [undefined, "email"], [["a1b2c3d4e5f6a7b8c9d0"], "email"]].every(([t, ty]) => parseConfirmLink(t, ty) === null),
  );
  check("cleanEmail: an address, trimmed", cleanEmail(" juan@example.com ") === "juan@example.com");
  check("cleanEmail: refuses non-emails", [null, "", "juan", "a b@c.d", "<script>@x.y z", 5].every((v) => cleanEmail(v) === null));
  check("/check-email is a logged-out page, /confirm-email is open to everyone", areaFor(CHECK_EMAIL_PATH) === "public" && areaFor(CONFIRM_EMAIL_PATH) === "open");
  const vendorViewer: Viewer = { kind: "user", userId: "u", role: "vendor" };
  check("logged in: /check-email -> home, /confirm-email stays", redirectFor(CHECK_EMAIL_PATH, vendorViewer) === "/vendor" && redirectFor(CONFIRM_EMAIL_PATH, vendorViewer) === null);
  check("suspended: /confirm-email still opens", redirectFor(CONFIRM_EMAIL_PATH, { ...vendorViewer, suspended: true }) === null);
}

async function viewerTests() {
  console.log("\ngetViewer (fail closed)");
  const quiet = console.error;
  console.error = () => {}; // the code under test logs failures on purpose

  const cases: [string, Parameters<typeof fakeClient>[0], string][] = [
    ["valid vendor profile -> vendor", { profile: async () => ({ data: { role: "vendor" }, error: null }) }, "user:vendor"],
    ["valid customer profile -> customer", { profile: async () => ({ data: { role: "customer" }, error: null }) }, "user:customer"],
    ["role query error -> unknown", { profile: async () => ({ data: null, error: { message: "boom" } }) }, "unknown"],
    ["role query throws -> unknown", { profile: async () => { throw new Error("network"); } }, "unknown"],
    ["missing profile -> unknown", { profile: async () => ({ data: null, error: null }) }, "unknown"],
    ["admin profile -> admin (Step 17)", { profile: async () => ({ data: { role: "admin" }, error: null }) }, "user:admin"],
    ["suspended customer -> customer, suspended", { profile: async () => ({ data: { role: "customer", suspended_at: "2026-12-02T00:00:00Z" }, error: null }) }, "user:customer:suspended"],
    ["invalid role 'Admin' -> unknown", { profile: async () => ({ data: { role: "Admin" }, error: null }) }, "unknown"],
    ["null role -> unknown", { profile: async () => ({ data: { role: null }, error: null }) }, "unknown"],
    ["getClaims error -> anon", { claims: async () => ({ data: null, error: { message: "expired" } }) }, "anon"],
    ["getClaims throws -> anon", { claims: async () => { throw new Error("network"); } }, "anon"],
    ["no claims (logged out) -> anon", { claims: async () => ({ data: null, error: null }) }, "anon"],
    ["claims without sub -> anon", { claims: async () => ({ data: { claims: {} }, error: null }) }, "anon"],
  ];
  for (const [name, opts, expected] of cases) {
    const v = await getViewer(fakeClient(opts));
    const got = v.kind === "user" ? `user:${v.role}${v.suspended ? ":suspended" : ""}` : v.kind;
    check(name, got === expected, got);
  }

  // Step 18
  const consent = async (data: Record<string, unknown>) => getViewer(fakeClient({ profile: async () => ({ data, error: null }) }));
  const agreed = await consent({ role: "customer", privacy_version: PRIVACY_VERSION });
  check("current notice version -> no consent screen", agreed.kind === "user" && !agreed.needsConsent, agreed);
  const none = await consent({ role: "customer", privacy_version: null });
  check("no consent -> consent screen", none.kind === "user" && none.needsConsent === true, none);
  const old = await consent({ role: "vendor", privacy_version: "2020-01-01" });
  check("an older notice version -> consent screen", old.kind === "user" && old.needsConsent === true, old);
  const deleted = await consent({ role: "customer", privacy_version: PRIVACY_VERSION, deleted_at: "2026-12-02T00:00:00Z" });
  check("deleted account (login still there) -> unknown (no page)", deleted.kind === "unknown", deleted);
  console.error = quiet;
}

// ---------------------------------------------------------------------------
// Part 2: integration tests against the running app
// ---------------------------------------------------------------------------

// Minimal cookie jar for one "browser".
class Jar {
  cookies = new Map<string, string>();

  update(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const gone =
        !value ||
        attrs.some((a) => /^max-age=0$/i.test(a)) ||
        attrs.some((a) => /^expires=/i.test(a) && new Date(a.slice(8)) < new Date());
      if (gone) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  authCookieNames() {
    return [...this.cookies.keys()].filter((k) => /^sb-.+-auth-token(\.\d+)?$/.test(k));
  }

  // Reads the Supabase session stored in the (possibly chunked) auth cookie.
  readSession(): Record<string, unknown> {
    const names = this.authCookieNames().sort((a, b) => chunkIndex(a) - chunkIndex(b));
    const raw = names.map((n) => this.cookies.get(n)).join("");
    const json = raw.startsWith("base64-")
      ? Buffer.from(raw.slice(7), "base64url").toString("utf8")
      : decodeURIComponent(raw);
    return JSON.parse(json);
  }

  // Replaces the session with a modified copy (stored as one unchunked cookie).
  writeSession(session: Record<string, unknown>) {
    const names = this.authCookieNames();
    const base = names[0].replace(/\.\d+$/, "");
    for (const n of names) this.cookies.delete(n);
    this.cookies.set(base, "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"));
  }

  clone() {
    const j = new Jar();
    j.cookies = new Map(this.cookies);
    return j;
  }
}

function chunkIndex(name: string) {
  const m = name.match(/\.(\d+)$/);
  return m ? Number(m[1]) : -1;
}

type Result = { status: number; location: string | null; body: string };

async function request(path: string, jar: Jar, init: RequestInit = {}): Promise<Result> {
  const res = await fetch(BASE + path, {
    ...init,
    redirect: "manual",
    headers: { ...(init.headers ?? {}), cookie: jar.header() },
  });
  jar.update(res);
  const loc = res.headers.get("location");
  const location = loc ? new URL(loc, BASE).pathname + new URL(loc, BASE).search : null;
  return { status: res.status, location, body: await res.text() };
}

function decodeHtml(s: string) {
  return s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

// Loads a page, finds its Nth form, fills in the fields, and submits it the way a
// browser without JavaScript would (Next.js progressive-enhancement form post).
async function submitForm(
  pagePath: string,
  jar: Jar,
  fields: Record<string, string>,
  formIndex: number | string = 0, // a number, or text the form contains (e.g. "Log out")
): Promise<Result> {
  const page = await request(pagePath, jar);
  const forms = page.body.match(/<form[\s\S]*?<\/form>/g) ?? [];
  const form = typeof formIndex === "number" ? forms[formIndex] : forms.find((f) => f.includes(formIndex));
  if (!form) throw new Error(`No form #${formIndex} on ${pagePath} (status ${page.status})`);

  const body = new FormData();
  for (const m of form.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?\/?>/g)) {
    body.append(decodeHtml(m[1]), decodeHtml(m[2] ?? ""));
  }
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  return request(pagePath, jar, { method: "POST", body, headers: { origin: BASE } });
}

const text = (r: Result) => decodeHtml(r.body);

async function expectRedirect(name: string, path: string, jar: Jar, to: string | null) {
  const r = await request(path, jar);
  if (to === null) check(`${name}: ${path} opens`, r.status === 200, `${r.status} ${r.location ?? ""}`);
  else check(`${name}: ${path} -> ${to}`, r.status >= 300 && r.status < 400 && r.location === to, `${r.status} ${r.location}`);
}

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

// Step 18: "Deleted user" profiles made by these tests (their login is gone, so
// deleteTestUsers() can't find them).
const leftoverProfiles = new Set<string>();

// Users made here have agreed to the Privacy Notice (like a real sign-up), unless agreed = false.
async function makeUser(name: string, role: "customer" | "vendor", agreed = true) {
  const email = `${name}${DOMAIN}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: {
      role,
      full_name: `Test ${name}`,
      phone: "0917 000 0000",
      ...(agreed ? { privacy_version: PRIVACY_VERSION } : {}),
    },
  });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  return { id: data.user.id, email };
}

async function login(email: string, jar = new Jar()) {
  if (!COOKIE_LOGIN) {
    const r = await submitForm("/login", jar, { email, password: PASSWORD });
    return { jar, r };
  }
  // Step 20: CAPTCHA on. Log in with the real password (secret-key client, no token), write
  // the session into the app's login cookie the way the app does (@supabase/ssr), then open
  // /login: proxy.ts sends a logged-in viewer on (home, /consent or /suspended).
  await cookieLogin(email, jar);
  const r = await request("/login", jar);
  return { jar, r };
}

async function cookieLogin(email: string, jar: Jar) {
  const session = await testSession({ email, password: PASSWORD });
  const ssr = createServerClient(url!, publishableKey!, {
    cookies: {
      getAll: () => [],
      setAll: (list) => {
        for (const c of list) {
          if (c.value) jar.cookies.set(c.name, c.value);
          else jar.cookies.delete(c.name);
        }
      },
    },
  });
  const { error } = await ssr.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw error;
  for (let i = 0; i < 20 && jar.authCookieNames().length === 0; i++) await new Promise((r) => setTimeout(r, 25));
  if (jar.authCookieNames().length === 0) throw new Error("cookie login: no login cookie was written");
}

// A redirect after logging in: the login action answers 303; with CAPTCHA on the test logs
// in by cookie and proxy.ts answers 307.
const moved = (r: Result) => r.status === 303 || (COOKIE_LOGIN && r.status === 307);

async function profileRole(userId: string) {
  const { data } = await admin.from("profiles").select("role, full_name, phone").eq("id", userId).maybeSingle();
  return data;
}

async function integrationTests() {
  try {
    await fetch(BASE + "/", { redirect: "manual" });
  } catch {
    console.log(`\nSKIPPED integration tests: no app running at ${BASE}. Start it with \`npm run dev\`.`);
    failed++;
    return;
  }

  CAPTCHA = await captchaIsOn();
  CONFIRM = await emailConfirmIsOn();
  COOKIE_LOGIN = CAPTCHA || process.env.AUTH_TEST_LOGIN === "cookie";
  console.log(`\nSupabase Auth: CAPTCHA ${CAPTCHA ? "ON" : "off"}, Confirm email ${CONFIRM ? "ON" : "off"}${COOKIE_LOGIN ? " (logging in by cookie)" : ""}`);

  await deleteTestUsers();
  try {
    const customer = await makeUser("customer", "customer");
    const vendor = await makeUser("vendor", "vendor");
    const tamper = await makeUser("tamper", "customer");
    const orphan = await makeUser("orphan", "customer");

    console.log("\nlogged out");
    const anon = new Jar();
    for (const p of ["/", "/login", "/signup", "/privacy", "/credits"]) await expectRedirect("anon", p, anon, null);
    {
      const page = await request("/privacy", anon);
      check("/privacy shows the notice with the contact", text(page).includes("Privacy Notice") && text(page).includes("klows.thesis@gmail.com") && text(page).includes("10173"));
      const landing = await request("/", anon);
      check("landing page links to /privacy", landing.body.includes('href="/privacy"'));
      check("landing page links to /credits", landing.body.includes('href="/credits"'));
      const credits = await request("/credits", anon);
      check("/credits lists the photo credits", text(credits).includes("Photo credits") && text(credits).includes("Wikimedia Commons") && text(credits).includes("CC BY-SA 4.0") && credits.body.includes("commons.wikimedia.org/wiki/File:"));
      const signup = await request("/signup", anon);
      const box = signup.body.match(/<input[^>]*name="privacy"[^>]*>/)?.[0] ?? "";
      check("sign-up has the unticked, required Privacy Notice checkbox", box.includes('type="checkbox"') && box.includes("required") && !box.includes("checked") && signup.body.includes('href="/privacy"'), box);
    }
    for (const p of ["/home", "/orders", "/vendor", "/vendor/orders"]) await expectRedirect("anon", p, anon, "/login");

    console.log("\nlogin form");
    {
      const jar = new Jar();
      const r = await submitForm("/login", jar, { email: customer.email, password: "wrong-password" });
      if (CAPTCHA) {
        check("CAPTCHA on: the login form without a token is refused (security check)", r.status === 200 && text(r).includes(CAPTCHA_FAILED) && jar.authCookieNames().length === 0, r.status);
        const r2 = await submitForm("/login", new Jar(), { email: customer.email, password: PASSWORD, "cf-turnstile-response": "made-up-token" });
        check("CAPTCHA on: a made-up token is refused, even with the right password", r2.status === 200 && text(r2).includes(CAPTCHA_FAILED), r2.status);
      } else {
        check("wrong password shows an error", r.status === 200 && text(r).includes("Wrong email or password."), r.status);
      }
    }
    {
      const jar = new Jar();
      const r = await submitForm("/login", jar, { email: "", password: "" });
      check("empty form shows an error", r.status === 200 && text(r).includes("Enter your email and password."), r.status);
      check("failed login sets no session", jar.authCookieNames().length === 0, jar.authCookieNames());
    }

    console.log("\ncustomer");
    const c = await login(customer.email);
    check("customer login -> /home", moved(c.r) && c.r.location === "/home", `${c.r.status} ${c.r.location}`);
    for (const p of ["/home", "/browse", "/browse?view=map", "/cart", "/orders", "/account", "/account/delete", "/privacy", "/credits"]) {
      await expectRedirect("customer", p, c.jar, null);
    }
    {
      const page = await request("/account", c.jar);
      check("customer Account links to /privacy, /credits and Delete my account", page.body.includes('href="/privacy"') && page.body.includes('href="/credits"') && page.body.includes('href="/account/delete"'));
      await expectRedirect("customer (agreed)", "/consent", c.jar, "/home");
    }
    for (const p of ["/vendor", "/vendor/orders", "/vendor/orders/1001", "/vendor/products", "/vendor/products/new", "/vendor/store", "/login", "/signup", "/"]) {
      await expectRedirect("customer", p, c.jar, "/home");
    }

    console.log("\nvendor");
    const v = await login(vendor.email);
    check("vendor login -> /vendor", moved(v.r) && v.r.location === "/vendor", `${v.r.status} ${v.r.location}`);
    for (const p of ["/vendor", "/vendor/orders", "/vendor/orders/1001", "/vendor/products", "/vendor/products/new", "/vendor/store", "/vendor/account/delete", "/privacy", "/credits"]) {
      await expectRedirect("vendor", p, v.jar, null);
    }
    for (const p of ["/home", "/browse", "/store/x", "/product/x", "/account", "/login", "/"]) {
      await expectRedirect("vendor", p, v.jar, "/vendor");
    }

    console.log("\nadmin (Step 17)");
    {
      const boss = await makeUser("boss", "customer");
      const { error: promoteError } = await admin.from("profiles").update({ role: "admin" }).eq("id", boss.id);
      check("admin role set with the secret key (setup)", !promoteError, promoteError);
      const a = await login(boss.email);
      check("admin login -> /admin", moved(a.r) && a.r.location === "/admin", `${a.r.status} ${a.r.location}`);
      await expectRedirect("admin", "/admin", a.jar, null);
      const page = await request("/admin", a.jar);
      check("admin: /admin shows the reports screen", text(page).includes("Klows admin") && text(page).includes("Open"));
      for (const p of ["/home", "/vendor", "/store/x", "/login", "/"]) await expectRedirect("admin", p, a.jar, "/admin");
      await expectRedirect("customer", "/admin", c.jar, "/home");
      await expectRedirect("vendor", "/admin", v.jar, "/vendor");
      await expectRedirect("anon", "/admin", new Jar(), "/login");
    }

    console.log("\nsuspended account (Step 17)");
    {
      const banned = await makeUser("banned", "customer");
      const b = await login(banned.email);
      check("logs in while active -> /home", b.r.location === "/home", b.r.location);
      const { error } = await admin.from("profiles").update({ suspended_at: new Date().toISOString() }).eq("id", banned.id);
      check("suspended with the secret key (setup)", !error, error);
      for (const p of ["/home", "/orders", "/account", "/"]) await expectRedirect("suspended", p, b.jar, "/suspended");
      const page = await request("/suspended", b.jar);
      check("/suspended says 'Your account is suspended'", page.status === 200 && text(page).includes("Your account is suspended"), page.status);
      const again = await login(banned.email);
      check("logging in again -> /suspended", moved(again.r) && again.r.location === "/suspended", `${again.r.status} ${again.r.location}`);
      const out = await submitForm("/suspended", b.jar, {}, "Log out");
      check("suspended: Log out -> /login", out.location === "/login", `${out.status} ${out.location}`);
      await expectRedirect("active customer", "/suspended", c.jar, "/home");
      await admin.from("profiles").update({ suspended_at: null }).eq("id", banned.id);
      const back = await login(banned.email);
      check("unsuspended: login -> /home again", back.r.location === "/home", back.r.location);
    }

    console.log("\nReview and accept the Privacy Notice (Step 18)");
    {
      const older = await makeUser("olduser", "customer", false);
      const { data: before } = await admin.from("profiles").select("privacy_consent_at, privacy_version").eq("id", older.id).single();
      check("an account made without consent has none saved", before?.privacy_consent_at === null && before?.privacy_version === null, before);
      const o = await login(older.email);
      check("login -> /consent", moved(o.r) && o.r.location === "/consent", `${o.r.status} ${o.r.location}`);
      for (const p of ["/home", "/orders", "/account", "/account/delete", "/"]) await expectRedirect("not agreed", p, o.jar, "/consent");
      await expectRedirect("not agreed", "/privacy", o.jar, null);
      const page = await request("/consent", o.jar);
      check("/consent says 'Review and accept the Privacy Notice'", page.status === 200 && text(page).includes("Review and accept the Privacy Notice"), page.status);
      const noBox = await submitForm("/consent", o.jar, {}, "Accept and continue");
      check("accepting without the tick is refused", noBox.status === 200 && text(noBox).includes("Tick the box"), `${noBox.status} ${noBox.location}`);
      const yes = await submitForm("/consent", o.jar, { privacy: "agree" }, "Accept and continue");
      check("Accept and continue -> /home", yes.status === 303 && yes.location === "/home", `${yes.status} ${yes.location}`);
      const { data: after } = await admin.from("profiles").select("privacy_consent_at, privacy_version").eq("id", older.id).single();
      check("consent time and version saved", after?.privacy_version === PRIVACY_VERSION && after?.privacy_consent_at !== null, after);
      await expectRedirect("agreed", "/home", o.jar, null);
      await expectRedirect("agreed", "/consent", o.jar, "/home");
      const again = await login(older.email);
      check("next login goes straight to /home (one time only)", again.r.location === "/home", again.r.location);

      // Users can't write the consent columns themselves.
      const client = createClient(url!, publishableKey!, noSession);
      await testSignIn(client, { email: older.email, password: PASSWORD });
      const { error: forge } = await client.from("profiles").update({ privacy_version: "2099-01-01" }).eq("id", older.id);
      check("a user can't change privacy_version directly", !!forge, forge);
      const { error: badVersion } = await client.rpc("accept_privacy_notice", { p_version: "yes" });
      check("accept_privacy_notice refuses a bad version", badVersion?.message === "INVALID_VERSION", badVersion);
      const { error: anonAccept } = await createClient(url!, publishableKey!, noSession).rpc("accept_privacy_notice", { p_version: PRIVACY_VERSION });
      check("accept_privacy_notice refuses logged-out callers", !!anonAccept, anonAccept);

      const oldVendor = await makeUser("oldvendor", "vendor", false);
      const ov = await login(oldVendor.email);
      check("vendor without consent: login -> /consent", ov.r.location === "/consent", ov.r.location);
      await expectRedirect("vendor not agreed", "/vendor", ov.jar, "/consent");
      const ovYes = await submitForm("/consent", ov.jar, { privacy: "agree" }, "Accept and continue");
      check("vendor: Accept and continue -> /vendor", ovYes.location === "/vendor", `${ovYes.status} ${ovYes.location}`);
    }

    console.log("\na deletion that stopped half-way (Step 18)");
    if (COOKIE_LOGIN) skip("login finishes a half-done deletion", "only the login form shows it; logging in by cookie");
    else {
      const half = await makeUser("halfdeleted", "customer");
      // As delete_account() leaves it, but the login wasn't deleted yet.
      const { error } = await admin.from("profiles").update({ full_name: "Deleted user", phone: null, deleted_at: new Date().toISOString() }).eq("id", half.id);
      check("profile marked deleted (setup)", !error, error);
      leftoverProfiles.add(half.id);
      const h = await login(half.email);
      check("login says 'This account was deleted.' and keeps no session", h.r.status === 200 && text(h.r).includes("This account was deleted.") && h.jar.authCookieNames().length === 0, `${h.r.status} ${h.r.location}`);
      const { data: gone } = await admin.auth.admin.getUserById(half.id);
      check("...and finishes it: the login is gone", !gone?.user, gone?.user?.id);
      const { data: kept } = await admin.from("profiles").select("full_name, deleted_at").eq("id", half.id).maybeSingle();
      check("the 'Deleted user' profile stays", kept?.full_name === "Deleted user" && kept?.deleted_at != null, kept);
      const retry = await request("/login?deleted=retry", new Jar());
      check("/login?deleted=retry explains what to do", text(retry).includes("once more to finish"));
    }

    console.log("\nrole in user_metadata is ignored");
    {
      const client = createClient(url!, publishableKey!, noSession);
      const { error: signInError } = await testSignIn(client, { email: tamper.email, password: PASSWORD });
      const { error: updError } = await client.auth.updateUser({ data: { role: "vendor" } });
      check("user can edit their own metadata (setup)", !signInError && !updError, signInError ?? updError);
      const t = await login(tamper.email);
      check("tampered user still goes to /home", t.r.location === "/home", t.r.location);
      await expectRedirect("tampered", "/vendor", t.jar, "/home");
      check("profiles.role is still customer", (await profileRole(tamper.id))?.role === "customer");
    }

    console.log("\nsession problems");
    {
      // Expired access token and an unusable refresh token: treated as logged out.
      const expired = c.jar.clone();
      const s = expired.readSession();
      expired.writeSession({ ...s, expires_at: Math.floor(Date.now() / 1000) - 3600, refresh_token: "not-a-real-token" });
      await expectRedirect("expired session", "/home", expired, "/login");
      await expectRedirect("expired session", "/login", expired, null);

      // Forged access token that has not "expired": signature check fails.
      const forged = c.jar.clone();
      const fs = forged.readSession();
      const [h, p] = String(fs.access_token).split(".");
      const claims = JSON.parse(Buffer.from(p, "base64url").toString());
      const fakeToken = `${h}.${Buffer.from(JSON.stringify({ ...claims, sub: vendor.id })).toString("base64url")}.invalidsignature`;
      forged.writeSession({ ...fs, access_token: fakeToken, expires_at: Math.floor(Date.now() / 1000) + 3600 });
      await expectRedirect("forged token", "/vendor", forged, "/login");
      await expectRedirect("forged token", "/home", forged, "/login");

      const garbage = new Jar();
      garbage.cookies.set(c.jar.authCookieNames()[0].replace(/\.\d+$/, ""), "base64-bm90IGpzb24");
      await expectRedirect("garbage cookie", "/home", garbage, "/login");
      await expectRedirect("garbage cookie", "/", garbage, null);
    }

    console.log("\nmissing profile (fail closed, no loop)");
    {
      const o = await login(orphan.email);
      check("orphan logs in while the profile exists", o.r.location === "/home", o.r.location);
      const { error } = await admin.from("profiles").delete().eq("id", orphan.id);
      check("profile deleted (setup)", !error, error);

      await expectRedirect("no profile", "/home", o.jar, "/login?error=account");
      await expectRedirect("no profile", "/vendor", o.jar, "/login?error=account");
      const errPage = await request("/login?error=account", o.jar);
      check("no profile: /login?error=account opens with a message", errPage.status === 200 && text(errPage).includes("load your account"), errPage.status);
      await expectRedirect("no profile", "/", o.jar, null);

      // Logging in again fails closed and leaves no session behind.
      if (COOKIE_LOGIN) skip("no profile: the login form shows an error and leaves no session", "only the login form shows it; logging in by cookie");
      else {
        const again = await login(orphan.email);
        check("no profile: login shows an error", again.r.status === 200 && text(again.r).includes("load your account"), `${again.r.status} ${again.r.location}`);
        check("no profile: login leaves no session", again.jar.authCookieNames().length === 0, again.jar.authCookieNames());
      }

      // The "Log out" button on the error page works.
      const out = await submitForm("/login?error=account", o.jar, {}, 0);
      check("no profile: Log out -> /login", out.location === "/login", `${out.status} ${out.location}`);
      await expectRedirect("no profile, logged out", "/home", o.jar, "/login");
    }

    console.log("\nlogout");
    {
      // Step 13: /account also has the details and password forms, so find Log out by its text.
      const out = await submitForm("/account", c.jar, {}, "Log out");
      check("Log out -> /login", out.status === 303 && out.location === "/login", `${out.status} ${out.location}`);
      check("Log out clears the auth cookie", c.jar.authCookieNames().length === 0, c.jar.authCookieNames());
      await expectRedirect("after logout", "/home", c.jar, "/login");
    }

    console.log("\nsign-up");
    const signupFields = (email: string, role: string) => ({
      role,
      full_name: "Test Signup",
      phone: "+1 555 0100",
      email,
      password: PASSWORD,
      privacy: "agree",
    });
    {
      const email = `noconsent${DOMAIN}`;
      const fields: Record<string, string> = signupFields(email, "customer");
      delete fields.privacy;
      const r = await submitForm("/signup", new Jar(), fields);
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const created = data.users.some((u) => u.email === email);
      check("sign-up without the Privacy Notice tick is refused", r.status === 200 && text(r).includes("agree to the Privacy Notice") && !created, `${r.status} created=${created}`);
      const r2 = await submitForm("/signup", new Jar(), { ...signupFields(email, "customer"), privacy: "yes" });
      check("a wrong checkbox value is refused too", r2.status === 200 && text(r2).includes("agree to the Privacy Notice"), r2.status);
    }
    for (const forgedRole of ["admin", "Vendor", "", "vendor "]) {
      const email = `forged${Math.random().toString(36).slice(2, 8)}${DOMAIN}`;
      const jar = new Jar();
      const r = await submitForm("/signup", jar, signupFields(email, forgedRole));
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const created = data.users.some((u) => u.email === email);
      check(`role ${JSON.stringify(forgedRole)} is rejected`, r.status === 200 && text(r).includes("Choose how you") && !created, `${r.status} created=${created}`);
    }
    {
      const jar = new Jar();
      const r = await submitForm("/signup", jar, { ...signupFields(`short${DOMAIN}`, "customer"), password: "12345" });
      check("short password is rejected", r.status === 200 && text(r).includes("at least 6 characters"), r.status);
    }
    if (CAPTCHA) {
      const email = `nocaptcha${DOMAIN}`;
      const r = await submitForm("/signup", new Jar(), signupFields(email, "customer"));
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const created = data.users.some((u) => u.email === email);
      check("CAPTCHA on: sign-up without a token is refused and makes no account", r.status === 200 && text(r).includes(CAPTCHA_FAILED) && !created, `${r.status} created=${created}`);
      skip("existing email / new customer / new vendor through the sign-up form", "the form needs a real CAPTCHA token; the account checks run below through the email link");
    } else {
      const jar = new Jar();
      const r = await submitForm("/signup", jar, signupFields(customer.email, "customer"));
      check("existing email shows an error", r.status === 200 && text(r).includes("already exists"), `${r.status} ${r.location}`);
    }
    if (CONFIRM && !CAPTCHA) {
      skip("new customer / new vendor through the sign-up form", "Confirm email is on: it would send an email to a .test address");
    }
    for (const role of CAPTCHA || CONFIRM ? [] : (["vendor", "customer"] as const)) {
      const email = `new${role}${DOMAIN}`;
      const jar = new Jar();
      const r = await submitForm("/signup", jar, signupFields(email, role));
      const home = role === "vendor" ? "/vendor" : "/home";
      check(`new ${role} -> ${home}`, r.status === 303 && r.location === home, `${r.status} ${r.location}`);
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const user = data.users.find((u) => u.email === email);
      const profile = user ? await profileRole(user.id) : null;
      check(`new ${role}: profile saved`, profile?.role === role && profile?.full_name === "Test Signup" && profile?.phone === "+1 555 0100", profile);
      const { data: consent } = await admin.from("profiles").select("privacy_consent_at, privacy_version").eq("id", user?.id ?? "").maybeSingle();
      check(`new ${role}: consent time and notice version saved`, consent?.privacy_version === PRIVACY_VERSION && !!consent?.privacy_consent_at && Math.abs(Date.parse(consent.privacy_consent_at) - Date.now()) < 120_000, consent);
      await expectRedirect(`new ${role}`, home, jar, null);
      if (role === "vendor") {
        const page = await request("/vendor", jar);
        check("new vendor sees 'Set up your store' (Step 13)", text(page).includes("Set up your store") && !text(page).includes("No store yet"));
      }
    }

    await emailConfirmTests(signupFields);
  } finally {
    await deleteTestUsers();
    for (const id of leftoverProfiles) await admin.from("profiles").delete().eq("id", id);
  }
}

// Step 20: "Check your email", "Send the link again" and the confirmation link. The links are
// made with the admin API (generateLink: an unconfirmed account and its link, no email sent),
// exactly what the "Confirm signup" email holds, so this runs with the settings on or off.
async function emailConfirmTests(signupFields: (email: string, role: string) => Record<string, string>) {
  console.log("\ncheck your email (Step 20)");
  {
    const anon = new Jar();
    const page = await request(CHECK_EMAIL_PATH, anon);
    check("/check-email opens logged out, with the resend form", page.status === 200 && text(page).includes("Check your email") && text(page).includes("Send the link again"), page.status);
    const withCookie = new Jar();
    withCookie.cookies.set(CHECK_EMAIL_COOKIE, encodeURIComponent(`someone${DOMAIN}`));
    const shown = await request(CHECK_EMAIL_PATH, withCookie);
    check("/check-email shows the address from the cookie (not the URL)", text(shown).includes(`someone${DOMAIN}`));
    const bad = new Jar();
    bad.cookies.set(CHECK_EMAIL_COOKIE, encodeURIComponent("<script>x</script>"));
    check("/check-email ignores a cookie that isn't an email", !text(await request(CHECK_EMAIL_PATH, bad)).includes("<script>x"));
    if (CAPTCHA) {
      const r = await submitForm(CHECK_EMAIL_PATH, new Jar(), { email: `someone${DOMAIN}` });
      check("CAPTCHA on: Send the link again without a token is refused", r.status === 200 && text(r).includes(CAPTCHA_FAILED), r.status);
    } else {
      skip("Send the link again", "CAPTCHA off: it would send an email to a .test address");
    }
    const r = await submitForm(CHECK_EMAIL_PATH, new Jar(), { email: "not-an-email" });
    check("Send the link again: a bad address is refused", r.status === 200 && text(r).includes("valid email address"), r.status);
  }

  console.log("\nconfirmation link (Step 20)");
  {
    const incomplete = await request(`${CONFIRM_EMAIL_PATH}?token_hash=x&type=email`, new Jar());
    check("an incomplete link says so (no button)", incomplete.status === 200 && text(incomplete).includes("isn't complete") && !text(incomplete).includes("Confirm my email"), incomplete.status);

    for (const role of ["vendor", "customer"] as const) {
      const email = `confirm${role}${DOMAIN}`;
      const f = signupFields(email, role);
      const { data, error } = await admin.auth.admin.generateLink({
        type: "signup",
        email,
        password: PASSWORD,
        options: { data: { role, full_name: f.full_name, phone: f.phone, privacy_version: PRIVACY_VERSION } },
      });
      if (error || !data.properties?.hashed_token) {
        check(`${role}: confirmation link made (setup)`, false, error?.message);
        continue;
      }
      check(`${role}: the account starts unconfirmed (setup)`, !data.user.email_confirmed_at, data.user.email_confirmed_at);
      const link = `${CONFIRM_EMAIL_PATH}?token_hash=${data.properties.hashed_token}&type=email`;
      const jar = new Jar();
      const page = await request(link, jar);
      check(`${role}: opening the link only shows the button (a link scanner can't use it)`, page.status === 200 && text(page).includes("Confirm my email") && jar.authCookieNames().length === 0, page.status);
      const { data: still } = await admin.auth.admin.getUserById(data.user.id);
      check(`${role}: still unconfirmed after only opening the link`, !still.user?.email_confirmed_at);

      const home = role === "vendor" ? "/vendor" : "/home";
      const r = await submitForm(link, jar, {}, "Confirm my email");
      check(`${role}: Confirm my email -> ${home}, logged in`, r.status === 303 && r.location === home && jar.authCookieNames().length > 0, `${r.status} ${r.location}`);
      const { data: after } = await admin.auth.admin.getUserById(data.user.id);
      check(`${role}: the email is confirmed`, !!after.user?.email_confirmed_at);
      const profile = await profileRole(data.user.id);
      check(`${role}: profile saved from the sign-up data`, profile?.role === role && profile?.full_name === "Test Signup", profile);
      const { data: consent } = await admin.from("profiles").select("privacy_version, privacy_consent_at").eq("id", data.user.id).maybeSingle();
      check(`${role}: consent saved`, consent?.privacy_version === PRIVACY_VERSION && !!consent?.privacy_consent_at, consent);
      await expectRedirect(`confirmed ${role}`, home, jar, null);

      const again = await submitForm(link, new Jar(), {}, "Confirm my email");
      check(`${role}: the same link a second time says it was used, and logs nobody in`, again.status === 200 && text(again).includes("expired or was already used"), again.status);
    }

    // A logged-in viewer can still open a link (someone else may be logged in on that phone).
    const other = await makeUser("confirmviewer", "customer");
    const o = await login(other.email);
    await expectRedirect("logged-in customer", `${CONFIRM_EMAIL_PATH}?token_hash=abcdefghijklmnop&type=email`, o.jar, null);
    await expectRedirect("logged-in customer", CHECK_EMAIL_PATH, o.jar, "/home");
  }
}

// The secret key must never reach the browser bundle.
function bundleTest() {
  console.log("\nbrowser bundle");
  const dir = ".next/static";
  if (!existsSync(dir)) {
    console.log("  (skipped: no .next/static; run `npm run build` first)");
    return;
  }
  const hits: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else {
        const content = readFileSync(p, "utf8");
        if (content.includes(secretKey!) || content.includes("SUPABASE_SECRET_KEY")) hits.push(p);
      }
    }
  };
  walk(dir);
  check("SUPABASE_SECRET_KEY is not in .next/static", hits.length === 0, hits);
}

unitTests();
captchaUnitTests();
await viewerTests();
bundleTest();
await integrationTests();

console.log(`\n${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ""}`);
process.exit(failed ? 1 : 0);
