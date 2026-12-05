// Reports and admin test (Step 17). Run with: npm run test:admin
//
// Part 1 (unit): the report rules (src/lib/reports.ts: reasons per target, checkReport,
//   messages, labels, timeAgo) and a scan for select('*') on reports / admin_actions.
// Part 2 (database): nobody can make themselves admin (sign-up metadata, profile update) or
//   write suspended_at / hidden_at; customers, vendors and logged-out users can't call any
//   admin function; submit_report() and the reports RLS (only what you can see, own reports
//   only, forged reporter ignored, admin_note unreadable, one open report per target);
//   every admin action logged; a hidden review (only the writer and admins read it, ratings
//   leave it out, no reply); a suspended store (not in nearby_vendors, get_vendor,
//   my_favorites, best sellers or popular; place_order refuses it; orders already placed can
//   still be handled); a suspended account (no orders, messages, reviews, replies or
//   reports; a vendor's store unlisted, computed from the owner, not copied); unsuspending
//   brings everything back; dismissing.
//   Uses ONLY its own throwaway users and stores (@klows-admintest.test) in the ocean far from
//   every demo store, deleted at the end (with the test admin's log) even when a check fails.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  REASONS_FOR,
  REASON_HINTS,
  REPORT_REASONS,
  TARGET_TYPES,
  adminMessage,
  checkReport,
  parseAdminFilter,
  reportMessage,
  stateLabel,
  timeAgo,
} from "../src/lib/reports.ts";
import { submitReportWith } from "../src/lib/reports-server.ts";
import { localParts } from "../src/lib/serve-time.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-admintest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-admintest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}`, detail ?? "");
  }
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as NonNullable<T>;
}

// ---------------------------------------------------------------------------
// Part 1: unit tests

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

function unitTests() {
  console.log("\nReasons");
  check("6 reasons, as in the database", REPORT_REASONS.join("|") === "Fake account|Spam|Abusive|Unsafe food|No-show|Other");
  check(
    "each target offers only known reasons, and always Other",
    TARGET_TYPES.every((t) => REASONS_FOR[t].every((r) => REPORT_REASONS.includes(r)) && REASONS_FOR[t].includes("Other")),
  );
  check("No-show is offered on orders, not on reviews or stores", REASONS_FOR.order.includes("No-show") && !REASONS_FOR.review.includes("No-show") && !REASONS_FOR.store.includes("No-show"));
  check("every reason has a hint", REPORT_REASONS.every((r) => REASON_HINTS[r].length > 5));

  console.log("\ncheckReport");
  check("no reason", checkReport({ reason: null, note: "" }) === "Choose a reason.");
  check("unknown reason", checkReport({ reason: "Bad vibes", note: "" }) === "Choose a reason.");
  check("Spam with no note is fine", checkReport({ reason: "Spam", note: "  " }) === "");
  check("Other needs a note", checkReport({ reason: "Other", note: "   " }) === "Tell us what happened.");
  check("Other with a note is fine", checkReport({ reason: "Other", note: "Rude" }) === "");
  check("500 characters is fine", checkReport({ reason: "Spam", note: "x".repeat(500) }) === "");
  check("501 characters is refused", /500/.test(checkReport({ reason: "Spam", note: "x".repeat(501) })));

  console.log("\nMessages and labels");
  const codes = ["ALREADY_REPORTED", "TARGET_NOT_FOUND", "INVALID_REASON", "NOTE_REQUIRED", "NOTE_TOO_LONG", "ACCOUNT_SUSPENDED", "NOT_ALLOWED", "NETWORK"];
  const msgs = codes.map(reportMessage);
  check("every report code has its own message", new Set(msgs).size === msgs.length && msgs.every((m) => m.length > 10));
  check("unknown report code: a general message", reportMessage("WHAT") === "Something went wrong. Please try again.");
  const adminCodes = ["NOT_ADMIN", "REVIEW_NOT_FOUND", "STORE_NOT_FOUND", "USER_NOT_FOUND", "CANNOT_SUSPEND_ADMIN", "REPORT_NOT_FOUND", "REPORT_CLOSED", "NOTE_REQUIRED", "NOTE_TOO_LONG", "NETWORK"];
  const adminMsgs = adminCodes.map(adminMessage);
  check("every admin code has its own message", new Set(adminMsgs).size === adminMsgs.length);
  check("filters: open by default", parseAdminFilter(undefined) === "open" && parseAdminFilter("x") === "open" && parseAdminFilter("done") === "done" && parseAdminFilter("log") === "log");
  check("state labels", stateLabel("suspended") === "Suspended" && stateLabel("hidden") === "Hidden" && stateLabel(null) === "Removed" && stateLabel("active") === "" && stateLabel("visible") === "");
  const t0 = Date.parse("2026-12-02T12:00:00Z");
  check(
    "timeAgo",
    timeAgo("2026-12-02T11:59:30Z", t0) === "just now" &&
      timeAgo("2026-12-02T11:55:00Z", t0) === "5 min ago" &&
      timeAgo("2026-12-02T09:00:00Z", t0) === "3 h ago" &&
      timeAgo("2026-12-01T11:00:00Z", t0) === "1 day ago" &&
      timeAgo("2026-11-28T12:00:00Z", t0) === "4 days ago",
  );

  console.log("\nCode scan");
  const bad = walk("src").filter((f) => /from\("(reports|admin_actions)"\)\s*\.select\("\*"\)/.test(readFileSync(f, "utf8")));
  check("no select('*') on reports or admin_actions", bad.length === 0, bad);
}

// ---------------------------------------------------------------------------
// Part 2: database tests (throwaway users and stores only)

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const mine = data.users.filter((u) => u.email?.endsWith(DOMAIN));
    if (mine.length) {
      // The test admin's log (its rows would otherwise stay with admin_id = null).
      must(await admin.from("admin_actions").delete().in("admin_id", mine.map((u) => u.id)), "delete test admin log");
    }
    for (const user of mine) {
      // FK cascades remove the profile, store, orders, reviews, messages and reports.
      const { error: delError } = await admin.auth.admin.deleteUser(user.id);
      if (delError) throw delError;
    }
    if (data.users.length < 1000) break;
  }
}

type TestUser = { id: string; client: SupabaseClient };

async function makeUser(name: string, role: string): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Test ${name}`, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: created.data.user.id, client };
}

const ZONES = [
  "Asia/Manila", "America/New_York", "Europe/London", "America/Los_Angeles", "Asia/Tokyo",
  "Asia/Kolkata", "Europe/Berlin", "America/Sao_Paulo", "Pacific/Auckland", "Asia/Dubai",
  "America/Chicago", "Australia/Sydney", "Pacific/Honolulu", "Asia/Bangkok",
];
function midDayZone(now: Date): string {
  const zone = ZONES.find((z) => {
    const h = localParts(now, z).seconds / 3600;
    return h >= 9 && h < 15;
  });
  if (!zone) throw new Error("No test time zone is at mid-day right now");
  return zone;
}

// In the South Atlantic, far from every demo store and the other suites' test stores.
const HOME = { lat: -20, lng: -20 };

const errCode = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const TZ = midDayZone(new Date());
  const local = localParts(new Date(), TZ);
  const hhmm = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
  const opens = hhmm(local.seconds - 2 * 3600);
  const closes = hhmm(local.seconds + 3 * 3600);
  console.log(`\nTest store time zone: ${TZ} (open ${opens}–${closes})`);

  const boss = await makeUser("boss", "customer");
  must(await admin.from("profiles").update({ role: "admin" }).eq("id", boss.id).select("id").single(), "make the test admin");
  const vendorA = await makeUser("vendora", "vendor");
  const vendorB = await makeUser("vendorb", "vendor");
  const juan = await makeUser("juan", "customer");
  const maria = await makeUser("maria", "customer");
  const anon = createClient(url!, publishableKey!, noSession);

  const makeStore = async (owner: TestUser, name: string) => {
    const store = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: owner.id, name, country_code: "US", timezone: TZ,
          location: `SRID=4326;POINT(${HOME.lng} ${HOME.lat})`, pickup_address: "1 Test Pier",
          offers_pickup: true, offers_delivery: false, delivery_fee: 0, min_order: 0, prep_minutes: 10,
          is_open: true, daily_capacity: 50,
        })
        .select("id")
        .single(),
      `insert ${name}`,
    );
    must(await admin.from("operating_hours").insert({ vendor_id: store.id, day_of_week: local.dow, opens, closes }), "insert hours");
    const product = must(
      await admin.from("products").insert({ vendor_id: store.id, name: `${name} rice`, price: 80, category: "rice", emoji: "🍛" }).select("id").single(),
      "insert product",
    );
    return { id: store.id as string, product: product.id as string };
  };
  const A = await makeStore(vendorA, "Admin Test A");
  const B = await makeStore(vendorB, "Admin Test B");

  // Past completed orders (history, inserted with the secret key like the seed).
  const now = new Date().toISOString();
  const pastOrder = async (customer: TestUser, store: { id: string; product: string }) => {
    const o = must(
      await admin
        .from("orders")
        .insert({
          customer_id: customer.id, vendor_id: store.id, fulfillment: "pickup", subtotal: 80, delivery_fee: 0, total: 80,
          status: "completed", created_at: now, updated_at: now, ended_at: now,
        })
        .select("id")
        .single(),
      "insert past order",
    );
    must(await admin.from("order_items").insert({ order_id: o.id, product_id: store.product, name: "rice", price: 80, qty: 1 }), "insert item");
    return Number(o.id);
  };
  const juanA = await pastOrder(juan, A);
  const mariaA = await pastOrder(maria, A);
  const juanA2 = await pastOrder(juan, A); // not reviewed yet
  await pastOrder(juan, B);
  await pastOrder(maria, B); // B: 2 orders of its rice = a best seller
  const review = async (order: number, customer: TestUser, rating: number, comment: string) =>
    Number(
      must(
        await admin.from("reviews").insert({ order_id: order, customer_id: customer.id, vendor_id: A.id, rating, comment }).select("id").single(),
        "insert review",
      ).id,
    );
  const badReview = await review(juanA, juan, 1, "Terrible, never order here");
  await review(mariaA, maria, 5, "Great");

  const at = { lat: HOME.lat, lng: HOME.lng };
  const nearby = async (who: TestUser) =>
    (must(await who.client.rpc("nearby_vendors", { ...at, radius_m: 2000 }), "nearby_vendors") as { id: string; rating_avg: number | null; rating_count: number }[]);
  const storeRow = async (who: TestUser, id: string) =>
    (must(await who.client.rpc("get_vendor", { p_vendor_id: id }), "get_vendor") as { rating_avg: number | null; rating_count: number }[])[0];
  const placeAt = (who: TestUser, store: { id: string; product: string }) =>
    who.client.rpc("place_order", { p_vendor_id: store.id, p_fulfillment: "pickup", p_items: [{ product_id: store.product, qty: 1 }] });
  const report = (who: TestUser, targetType: string, targetId: string | number, reason = "Spam", note: string | null = null) =>
    who.client.rpc("submit_report", { p_target_type: targetType, p_target_id: String(targetId), p_reason: reason, p_note: note });
  const reportRow = async (id: number) =>
    must(await admin.from("reports").select("status, admin_note, resolved_by, resolved_at").eq("id", id).single(), "read report");
  const logCount = async () =>
    must(await admin.from("admin_actions").select("id", { count: "exact" }).eq("admin_id", boss.id), "log").length;

  // -------------------------------------------------------------------------
  console.log("\nNobody can make themselves admin");
  {
    const forged = await makeUser("forged", "admin");
    const p = must(await admin.from("profiles").select("role").eq("id", forged.id).single(), "forged profile");
    check("sign-up with role 'admin' in the metadata becomes a customer", p.role === "customer", p.role);
    const upd = await juan.client.from("profiles").update({ role: "admin" }).eq("id", juan.id);
    const juanRole = must(await admin.from("profiles").select("role").eq("id", juan.id).single(), "juan role").role;
    check("a customer can't change their own role", !!upd.error && juanRole === "customer", upd.error?.message);
    const vupd = await vendorA.client.from("profiles").update({ role: "admin" }).eq("id", vendorA.id);
    check("a vendor can't change their own role", !!vupd.error, vupd.error?.message);
    check("a user can't write their own suspended_at", !!(await maria.client.from("profiles").update({ suspended_at: now }).eq("id", maria.id)).error);
    check("a vendor can't write their store's suspended_at", !!(await vendorA.client.from("vendors").update({ suspended_at: null }).eq("id", A.id)).error);
    check("a vendor can't read vendors.suspended_at directly", !!(await vendorA.client.from("vendors").select("suspended_at").eq("id", A.id)).error);
    check("nobody can write reviews.hidden_at directly", !!(await juan.client.from("reviews").update({ hidden_at: now }).eq("id", badReview)).error);
    check("is_admin(): false for a customer and a vendor", (await juan.client.rpc("is_admin")).data === false && (await vendorA.client.rpc("is_admin")).data === false);
    check("is_admin(): true for the admin", (await boss.client.rpc("is_admin")).data === true);
    check("logged out: is_admin() refused", !!(await anon.rpc("is_admin")).error);
  }

  console.log("\nAdmin functions refuse everyone else");
  {
    const calls: [string, Record<string, unknown>][] = [
      ["admin_reports", { p_status: "open" }],
      ["admin_report", { p_report_id: 1 }],
      ["admin_log", {}],
      ["admin_set_review_hidden", { p_review_id: badReview, p_hidden: true }],
      ["admin_set_store_suspended", { p_vendor_id: B.id, p_suspended: true }],
      ["admin_set_account_suspended", { p_user_id: maria.id, p_suspended: true }],
      ["admin_dismiss_report", { p_report_id: 1, p_note: "x" }],
    ];
    for (const [who, user] of [["customer", juan], ["vendor", vendorA]] as const) {
      const codes = [];
      for (const [fn, args] of calls) codes.push(errCode(await user.client.rpc(fn, args)));
      check(`a ${who} gets NOT_ADMIN from all 7 admin functions`, codes.every((c) => c === "NOT_ADMIN"), codes);
    }
    const anonCodes = [];
    for (const [fn, args] of calls) anonCodes.push(errCode(await anon.rpc(fn, args)));
    check("logged out: every admin function refused", anonCodes.every((c) => c !== "ok"), anonCodes);
    const hidden = must(await admin.from("reviews").select("hidden_at").eq("id", badReview).single(), "review").hidden_at;
    const bSusp = must(await admin.from("vendors").select("suspended_at").eq("id", B.id).single(), "B").suspended_at;
    const mSusp = must(await admin.from("profiles").select("suspended_at").eq("id", maria.id).single(), "maria").suspended_at;
    check("…and nothing changed", hidden === null && bSusp === null && mSusp === null);
    check("a customer reads no admin log", must(await juan.client.from("admin_actions").select("id"), "log").length === 0);
    check("a customer can't write the admin log", !!(await juan.client.from("admin_actions").insert({ action: "hide_review", target_type: "review", target_id: "1" })).error);
  }

  // -------------------------------------------------------------------------
  console.log("\nReporting");
  const rStore = await report(juan, "store", B.id);
  check("a customer reports a store", !rStore.error && Number(rStore.data) > 0, rStore.error?.message);
  check("the same store again: ALREADY_REPORTED", errCode(await report(juan, "store", B.id)) === "ALREADY_REPORTED");
  check("upper-case id is the same target", errCode(await report(juan, "store", B.id.toUpperCase())) === "ALREADY_REPORTED");
  const rOrder = await report(juan, "order", juanA, "No-show");
  check("a customer reports their own order", !rOrder.error, rOrder.error?.message);
  check("someone else's order: TARGET_NOT_FOUND", errCode(await report(juan, "order", mariaA)) === "TARGET_NOT_FOUND");
  const rVendorOrder = await report(vendorA, "order", mariaA, "Abusive");
  check("a vendor reports an order of their store", !rVendorOrder.error, rVendorOrder.error?.message);
  check("a vendor can't report another store's order", errCode(await report(vendorB, "order", juanA)) === "TARGET_NOT_FOUND");
  const rReview = await report(vendorA, "review", badReview, "Abusive", "Rude and untrue");
  check("a vendor reports a review of their store", !rReview.error, rReview.error?.message);
  const rReview2 = await report(maria, "review", badReview, "Spam");
  check("another customer reports the same review", !rReview2.error, rReview2.error?.message);
  check("you can't report your own review", errCode(await report(juan, "review", badReview)) === "TARGET_NOT_FOUND");
  check("a vendor can't report their own store", errCode(await report(vendorA, "store", A.id)) === "TARGET_NOT_FOUND");
  const rUser = await report(juan, "user", vendorA.id, "Abusive");
  check("someone you ordered from can be reported", !rUser.error, rUser.error?.message);
  check("someone you never dealt with: TARGET_NOT_FOUND", errCode(await report(juan, "user", maria.id)) === "TARGET_NOT_FOUND");
  check("yourself: TARGET_NOT_FOUND", errCode(await report(juan, "user", juan.id)) === "TARGET_NOT_FOUND");
  check("a made-up store id: TARGET_NOT_FOUND", errCode(await report(juan, "store", crypto.randomUUID())) === "TARGET_NOT_FOUND");
  check("not a uuid: TARGET_NOT_FOUND", errCode(await report(juan, "store", "abc'; drop table x")) === "TARGET_NOT_FOUND");
  check("unknown target type: INVALID_TARGET", errCode(await report(juan, "product", A.product)) === "INVALID_TARGET");
  check("unknown reason: INVALID_REASON", errCode(await report(maria, "store", B.id, "Ugly")) === "INVALID_REASON");
  check("Other with no note: NOTE_REQUIRED", errCode(await report(maria, "store", B.id, "Other", "  ")) === "NOTE_REQUIRED");
  check("501 characters: NOTE_TOO_LONG", errCode(await report(maria, "store", B.id, "Spam", "x".repeat(501))) === "NOTE_TOO_LONG");
  check("the admin can't send reports: NOT_ALLOWED", errCode(await report(boss, "store", B.id)) === "NOT_ALLOWED");
  check("logged out: refused", !!(await anon.rpc("submit_report", { p_target_type: "store", p_target_id: B.id, p_reason: "Spam" })).error);

  console.log("\nReports: direct table access");
  {
    const forged = await maria.client.from("reports").insert({ target_type: "store", target_id: B.id, reason: "Spam", reporter_id: juan.id });
    check("a forged reporter_id is refused (no column grant)", !!forged.error, forged.error?.message);
    const status = await maria.client.from("reports").insert({ target_type: "store", target_id: B.id, reason: "Spam", status: "resolved" });
    check("sending a status is refused", !!status.error);
    const unseen = await maria.client.from("reports").insert({ target_type: "order", target_id: String(juanA), reason: "Spam" });
    check("a direct insert about something you can't see is refused (RLS)", !!unseen.error);
    const direct = await maria.client.from("reports").insert({ target_type: "store", target_id: B.id, reason: "Unsafe food" }).select("id, reporter_id, status").single();
    check("a direct insert is saved as yours, open", !direct.error && direct.data?.reporter_id === maria.id && direct.data?.status === "open", direct.error?.message);
    const mine = must(await juan.client.from("reports").select("id, reporter_id"), "juan's reports");
    check("a user reads only their own reports", mine.length === 3 && mine.every((r) => r.reporter_id === juan.id), mine.length);
    check("…another user reads none of them", must(await vendorB.client.from("reports").select("id"), "B reports").length === 0);
    check("admin_note can't be read by users", !!(await juan.client.from("reports").select("admin_note")).error);
    check("select('*') is refused", !!(await juan.client.from("reports").select("*")).error);
    const upd = await juan.client.from("reports").update({ status: "dismissed" }).eq("id", Number(rStore.data));
    const del = await juan.client.from("reports").delete().eq("id", Number(rStore.data)).select("id");
    check("users can't change or delete their reports", !!upd.error && (!!del.error || (del.data ?? []).length === 0));
    check("…the report is still open", (await reportRow(Number(rStore.data))).status === "open");
  }

  console.log("\nReporting from the app's Server Action helper");
  {
    const ok = await submitReportWith(maria.client, { targetType: "order", targetId: mariaA, reason: "Other", note: "Food was cold" });
    check("sends and says thanks", ok.ok && ok.message === "Thanks, we'll look into it.", ok);
    const again = await submitReportWith(maria.client, { targetType: "order", targetId: mariaA, reason: "Spam", note: "" });
    check("already reported: a clear message", !again.ok && again.message.startsWith("You already reported this"), again);
    const bad = await submitReportWith(maria.client, { targetType: "order", targetId: mariaA, reason: "Other", note: "" });
    check("checked before sending (Other needs a note)", !bad.ok && bad.message === "Tell us what happened.");
    const unknown = await submitReportWith(maria.client, { targetType: "planet", targetId: "x", reason: "Spam" });
    check("an unknown target type never reaches the database", !unknown.ok);
  }

  console.log("\nThe admin's list");
  {
    const open = must(await boss.client.rpc("admin_reports", { p_status: "open" }), "admin_reports") as {
      id: number; target_type: string; target_title: string | null; reporter_name: string; admin_note: string | null;
    }[];
    const ids = new Set(open.map((r) => r.id));
    check("the admin sees every user's open reports", [rStore, rOrder, rVendorOrder, rReview, rReview2, rUser].every((r) => ids.has(Number(r.data))));
    const rev = open.find((r) => r.id === Number(rReview.data));
    check("each with what was reported", rev?.target_title === "1-star review of Admin Test A" && rev?.reporter_name === "Test vendora", rev);
    const one = must(await boss.client.rpc("admin_report", { p_report_id: Number(rReview.data) }), "admin_report") as {
      target: { customer_id: string; comment: string; hidden: boolean }; other_open: number; reporter: { name: string };
    };
    check("one report: the review in full, with its writer", one.target.customer_id === juan.id && one.target.comment === "Terrible, never order here" && !one.target.hidden);
    check("one report: other open reports on the same target", one.other_open === 1, one.other_open);
    check("an unknown report: null", (await boss.client.rpc("admin_report", { p_report_id: 999999999 })).data === null);
  }

  // -------------------------------------------------------------------------
  console.log("\nHide a review");
  {
    const before = await storeRow(maria, A.id);
    check("before: rating 3.0 from 2 reviews", Number(before.rating_avg) === 3 && before.rating_count === 2, before);
    must(await maria.client.from("favorites").insert({ vendor_id: A.id }), "maria favorites A");
    const logBefore = await logCount();
    const hide = await boss.client.rpc("admin_set_review_hidden", { p_review_id: badReview, p_hidden: true, p_note: "Abusive", p_report_id: Number(rReview.data) });
    check("the admin hides the review", !hide.error, hide.error?.message);
    const r1 = await reportRow(Number(rReview.data));
    check("…the report is resolved with the note", r1.status === "resolved" && r1.admin_note === "Abusive" && r1.resolved_by === boss.id && !!r1.resolved_at, r1);
    check("…the other open report on the same review too", (await reportRow(Number(rReview2.data))).status === "resolved");
    check("…and logged", (await logCount()) === logBefore + 1);
    const log = must(await admin.from("admin_actions").select("action, target_type, target_id, note, report_id").eq("admin_id", boss.id).order("id", { ascending: false }).limit(1).single(), "last log");
    check("…log row: hide_review, the review, the note, the report", log.action === "hide_review" && log.target_type === "review" && log.target_id === String(badReview) && log.note === "Abusive" && Number(log.report_id) === Number(rReview.data), log);

    check("another customer can't read it", must(await maria.client.from("reviews").select("id").eq("id", badReview), "maria").length === 0);
    check("the store's owner can't read it", must(await vendorA.client.from("reviews").select("id").eq("id", badReview), "vendorA").length === 0);
    const own = must(await juan.client.from("reviews").select("id, hidden_at").eq("id", badReview), "juan");
    check("the writer still reads it, marked hidden", own.length === 1 && !!own[0].hidden_at);
    check("the admin reads it", must(await boss.client.from("reviews").select("id").eq("id", badReview), "boss").length === 1);
    const after = await storeRow(maria, A.id);
    check("get_vendor(): rating 5.0 from 1 review", Number(after.rating_avg) === 5 && after.rating_count === 1, after);
    const near = (await nearby(maria)).find((v) => v.id === A.id);
    check("nearby_vendors(): the same", Number(near?.rating_avg) === 5 && near?.rating_count === 1, near);
    const fav = (must(await maria.client.rpc("my_favorites", at), "my_favorites") as { id: string; rating_count: number }[]).find((v) => v.id === A.id);
    check("my_favorites(): the same", fav?.rating_count === 1, fav);
    check("the owner can't reply to it", errCode(await vendorA.client.rpc("reply_to_review", { p_review_id: badReview, p_reply: "Hi" })) === "REVIEW_NOT_FOUND");
    check("a hidden review can't be reported again", errCode(await report(maria, "review", badReview, "Abusive")) === "TARGET_NOT_FOUND");

    const show = await boss.client.rpc("admin_set_review_hidden", { p_review_id: badReview, p_hidden: false, p_note: "Checked again" });
    check("the admin shows it again", !show.error, show.error?.message);
    check("…everyone reads it again", must(await maria.client.from("reviews").select("id").eq("id", badReview), "maria").length === 1);
    check("…and it counts again", (await storeRow(maria, A.id)).rating_count === 2);
    check("…logged as unhide_review", must(await admin.from("admin_actions").select("action").eq("admin_id", boss.id).order("id", { ascending: false }).limit(1).single(), "log").action === "unhide_review");
    check("an unknown review: REVIEW_NOT_FOUND", errCode(await boss.client.rpc("admin_set_review_hidden", { p_review_id: 999999999, p_hidden: true })) === "REVIEW_NOT_FOUND");
  }

  // -------------------------------------------------------------------------
  console.log("\nSuspend a store");
  {
    must(await juan.client.from("favorites").insert({ vendor_id: B.id }), "juan favorites B");
    check("before: B is near", (await nearby(juan)).some((v) => v.id === B.id));
    const best = must(await juan.client.rpc("best_sellers", { ...at, radius_m: 2000 }), "best_sellers") as { vendor_id: string }[];
    check("before: B has a best seller", best.some((x) => x.vendor_id === B.id));
    const pending = await placeAt(juan, B);
    check("before: juan places an order at B", !pending.error, pending.error?.message);

    const s = await boss.client.rpc("admin_set_store_suspended", { p_vendor_id: B.id, p_suspended: true, p_note: "Fake store", p_report_id: Number(rStore.data) });
    check("the admin suspends store B", !s.error, s.error?.message);
    check("…the store report is resolved", (await reportRow(Number(rStore.data))).status === "resolved");
    check("…maria's report on the same store too", must(await admin.from("reports").select("status").eq("target_type", "store").eq("target_id", B.id).eq("status", "open"), "open B").length === 0);
    check("not in nearby_vendors()", !(await nearby(juan)).some((v) => v.id === B.id));
    check("get_vendor() returns nothing", must(await juan.client.rpc("get_vendor", { p_vendor_id: B.id }), "get_vendor").length === 0);
    check("not in my_favorites()", !(must(await juan.client.rpc("my_favorites", at), "fav") as { id: string }[]).some((v) => v.id === B.id));
    check("not in best_sellers()", !(must(await juan.client.rpc("best_sellers", { ...at, radius_m: 2000 }), "best") as { vendor_id: string }[]).some((x) => x.vendor_id === B.id));
    check("store_best_sellers() is empty", must(await juan.client.rpc("store_best_sellers", { p_vendor_id: B.id }), "store best").length === 0);
    check("not in popular_near_you()", !(must(await juan.client.rpc("popular_near_you", { ...at, radius_m: 2000 }), "popular") as { vendor_id: string }[]).some((x) => x.vendor_id === B.id));
    check("place_order() refuses it: STORE_SUSPENDED", errCode(await placeAt(maria, B)) === "STORE_SUSPENDED");
    check("it can't be reported any more", errCode(await report(maria, "store", B.id, "Spam")) === "TARGET_NOT_FOUND");
    const mine = must(await vendorB.client.rpc("get_my_vendor"), "get_my_vendor") as { suspended: boolean }[];
    check("the vendor sees suspended = true", mine[0]?.suspended === true);
    const acc = await vendorB.client.rpc("update_order_status", { p_order_id: Number(pending.data), p_new_status: "accepted" });
    check("orders already placed can still be handled", !acc.error, acc.error?.message);
    check("the owner's account is not suspended", must(await admin.from("profiles").select("suspended_at").eq("id", vendorB.id).single(), "B owner").suspended_at === null);
    check("store A is unaffected", (await nearby(juan)).some((v) => v.id === A.id));

    const u = await boss.client.rpc("admin_set_store_suspended", { p_vendor_id: B.id, p_suspended: false });
    check("the admin unsuspends it", !u.error, u.error?.message);
    check("…it is near again", (await nearby(juan)).some((v) => v.id === B.id));
    check("…and takes orders again", !(await placeAt(maria, B)).error);
    check("an unknown store: STORE_NOT_FOUND", errCode(await boss.client.rpc("admin_set_store_suspended", { p_vendor_id: crypto.randomUUID(), p_suspended: true })) === "STORE_NOT_FOUND");
  }

  // -------------------------------------------------------------------------
  console.log("\nSuspend a customer's account");
  {
    const active = await placeAt(juan, A);
    check("before: juan orders at A", !active.error, active.error?.message);
    const activeId = Number(active.data);
    const s = await boss.client.rpc("admin_set_account_suspended", { p_user_id: juan.id, p_suspended: true, p_note: "No-shows" });
    check("the admin suspends juan", !s.error, s.error?.message);
    const prof = must(await juan.client.from("profiles").select("suspended_at").eq("id", juan.id).single(), "own profile");
    check("juan can read that he is suspended (for /suspended)", !!prof.suspended_at);
    check("place_order(): ACCOUNT_SUSPENDED", errCode(await placeAt(juan, A)) === "ACCOUNT_SUSPENDED");
    check("send_message(): ACCOUNT_SUSPENDED", errCode(await juan.client.rpc("send_message", { p_order_id: activeId, p_body: "Hello" })) === "ACCOUNT_SUSPENDED");
    check("a direct message insert is refused (RLS)", !!(await juan.client.from("messages").insert({ order_id: activeId, body: "Hello" })).error);
    check("submit_review(): ACCOUNT_SUSPENDED", errCode(await juan.client.rpc("submit_review", { p_order_id: juanA2, p_rating: 5 })) === "ACCOUNT_SUSPENDED");
    check("a direct review insert is refused (RLS)", !!(await juan.client.from("reviews").insert({ order_id: juanA2, rating: 5 })).error);
    check("submit_report(): ACCOUNT_SUSPENDED", errCode(await report(juan, "store", A.id)) === "ACCOUNT_SUSPENDED");
    const unsusp = await juan.client.from("profiles").update({ suspended_at: null }).eq("id", juan.id);
    check("juan can't unsuspend himself", !!unsusp.error);
    check("the vendor can still message juan's order", !(await vendorA.client.rpc("send_message", { p_order_id: activeId, p_body: "We got your order" })).error);
    check("the admin can't be suspended: CANNOT_SUSPEND_ADMIN", errCode(await boss.client.rpc("admin_set_account_suspended", { p_user_id: boss.id, p_suspended: true })) === "CANNOT_SUSPEND_ADMIN");
    check("an unknown account: USER_NOT_FOUND", errCode(await boss.client.rpc("admin_set_account_suspended", { p_user_id: crypto.randomUUID(), p_suspended: true })) === "USER_NOT_FOUND");

    const u = await boss.client.rpc("admin_set_account_suspended", { p_user_id: juan.id, p_suspended: false });
    check("the admin unsuspends juan", !u.error, u.error?.message);
    check("…he can order again", !(await placeAt(juan, A)).error);
    check("…and message again", !(await juan.client.rpc("send_message", { p_order_id: activeId, p_body: "Thanks" })).error);
  }

  console.log("\nSuspend a vendor's account (the store follows, computed)");
  {
    const s = await boss.client.rpc("admin_set_account_suspended", { p_user_id: vendorA.id, p_suspended: true });
    check("the admin suspends vendor A's account", !s.error, s.error?.message);
    check("store A leaves nearby_vendors()", !(await nearby(maria)).some((v) => v.id === A.id));
    check("get_vendor(A) returns nothing", must(await maria.client.rpc("get_vendor", { p_vendor_id: A.id }), "get_vendor").length === 0);
    check("place_order() at A: STORE_SUSPENDED", errCode(await placeAt(maria, A)) === "STORE_SUSPENDED");
    check("vendors.suspended_at of A is NOT set (worked out from the owner)", must(await admin.from("vendors").select("suspended_at").eq("id", A.id).single(), "A").suspended_at === null);
    check("vendor A can't reply to reviews: ACCOUNT_SUSPENDED", errCode(await vendorA.client.rpc("reply_to_review", { p_review_id: badReview, p_reply: "Hi" })) === "ACCOUNT_SUSPENDED");
    check("vendor A can't send reports: ACCOUNT_SUSPENDED", errCode(await report(vendorA, "order", juanA2)) === "ACCOUNT_SUSPENDED");

    must(await boss.client.rpc("admin_set_store_suspended", { p_vendor_id: A.id, p_suspended: true }), "suspend store A");
    must(await boss.client.rpc("admin_set_account_suspended", { p_user_id: vendorA.id, p_suspended: false }), "unsuspend vendor A");
    check("store and account are separate: account back, store still suspended", !(await nearby(maria)).some((v) => v.id === A.id));
    must(await boss.client.rpc("admin_set_store_suspended", { p_vendor_id: A.id, p_suspended: false }), "unsuspend store A");
    check("both back: A is near again", (await nearby(maria)).some((v) => v.id === A.id));
  }

  // -------------------------------------------------------------------------
  console.log("\nDismiss");
  {
    // (rUser was resolved when vendor A's account was suspended: an action closes the open
    // reports on its target.)
    check("suspending an account resolved the open report on that account", (await reportRow(Number(rUser.data))).status === "resolved");
    const id = Number(rVendorOrder.data);
    check("no note: NOTE_REQUIRED", errCode(await boss.client.rpc("admin_dismiss_report", { p_report_id: id, p_note: "  " })) === "NOTE_REQUIRED");
    check("a note over 500: NOTE_TOO_LONG", errCode(await boss.client.rpc("admin_dismiss_report", { p_report_id: id, p_note: "x".repeat(501) })) === "NOTE_TOO_LONG");
    const d = await boss.client.rpc("admin_dismiss_report", { p_report_id: id, p_note: "Talked to both, a misunderstanding" });
    check("the admin dismisses with a note", !d.error, d.error?.message);
    const r = await reportRow(id);
    check("…dismissed, with the note", r.status === "dismissed" && r.admin_note === "Talked to both, a misunderstanding");
    check("…logged as dismiss_report", must(await admin.from("admin_actions").select("action, report_id").eq("admin_id", boss.id).order("id", { ascending: false }).limit(1).single(), "log").action === "dismiss_report");
    check("again: REPORT_CLOSED", errCode(await boss.client.rpc("admin_dismiss_report", { p_report_id: id, p_note: "again" })) === "REPORT_CLOSED");
    check("unknown: REPORT_NOT_FOUND", errCode(await boss.client.rpc("admin_dismiss_report", { p_report_id: 999999999, p_note: "x" })) === "REPORT_NOT_FOUND");
    check("once closed, the same thing can be reported again", !(await report(vendorA, "order", mariaA, "Abusive")).error);
    const done = must(await boss.client.rpc("admin_reports", { p_status: "done" }), "done") as { id: number; status: string }[];
    check("'Done' lists the resolved and dismissed reports", done.some((x) => x.id === id && x.status === "dismissed") && done.some((x) => x.id === Number(rReview.data)));
  }

  console.log("\nThe log");
  {
    const log = must(await boss.client.rpc("admin_log"), "admin_log") as { action: string; admin_name: string; target_title: string | null }[];
    const mine = log.filter((l) => l.admin_name === "Test boss");
    check("every action is in the log with the admin's name", mine.length === (await logCount()) && mine.length >= 10, mine.length);
    check("…with what it was about", mine.some((l) => l.action === "suspend_store" && l.target_title === "Admin Test B"));
  }
}

// ---------------------------------------------------------------------------

async function main() {
  console.log("Reports and admin tests (Step 17)");
  unitTests();
  try {
    await databaseTests();
  } catch (err) {
    failed++;
    console.log("  FAIL  database tests stopped:", err instanceof Error ? err.message : err);
  } finally {
    try {
      await deleteTestUsers();
      const left = must(await admin.from("vendors").select("id").like("name", "Admin Test%"), "check cleanup");
      check("cleanup: no test stores left", left.length === 0, left);
    } catch (err) {
      failed++;
      console.log("  FAIL  cleanup:", err instanceof Error ? err.message : err);
    }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main();
