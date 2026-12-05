// Push notifications test (Step 15b). Run with: npm run test:push
// Needs the app running (npm run dev, or next start) for Part 3; set PUSH_TEST_URL if it
// isn't http://localhost:3000. The app must have the same PUSH_WEBHOOK_SECRET (.env.local).
//
// Part 1 (unit): the rules in src/lib/push.ts (push-service addresses only, the browser's
//   keys, the VAPID key bytes, what the card shows on each phone, iPhone detection, tags,
//   payload, TTL/urgency, 404/410 = gone), the webhook checks in src/lib/push-server.ts, the
//   service worker (public/sw.js, run in a sandbox: shows the alert with the safe link,
//   nothing while Klows is open and in front except on Safari, a tap opens/moves to the
//   page, never another site) and the proxy matcher (sw.js, the manifest and /api/push are
//   not sent to login).
// Part 2 (database): save_push_subscription() (own rows, every bad address or key refused,
//   logged out / suspended / deleted refused, an endpoint moves to the account that saves it,
//   10 per account), the RLS and grants (read and delete only your own; no insert, no update),
//   a deleted account's rows removed, and sendPushFor() with a fake sender (only that user's
//   phones, the payload, 404/410 removed, other errors kept, read or unknown = nothing sent).
// Part 3 (the running app): /api/push refuses a missing or wrong secret and a bad body,
//   sends a real notification (to nobody), skips a read one; /sw.js, the manifest and the
//   icons are served without a login.
// Part 4 (only when Supabase Vault has klows_push_url and klows_push_secret): the database
//   trigger really calls the deployed /api/push for a new notification and for a grouped
//   chat update (created_at moved), and NOT for marking it read. Checked in pg_net's
//   responses with a read-only `supabase db query`.
//   Uses ONLY its own throwaway users (@klows-pushtest.test) and deletes them (and the
//   "Deleted user" profile) at the end, even when a check fails or the run stops.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import {
  isIos,
  isPushEndpoint,
  pushOptions,
  pushPayload,
  pushSaveMessage,
  pushState,
  pushTag,
  subscriptionGone,
  subscriptionKeys,
  vapidKeyBytes,
  PUSH_TEXT,
  type PushEnv,
} from "../src/lib/push.ts";
import { sendPushFor, webhookAuthorized, webhookId, type PushSender, type PushTarget } from "../src/lib/push-server.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const webhookSecret = process.env.PUSH_WEBHOOK_SECRET;
const APP = (process.env.PUSH_TEST_URL ?? "http://localhost:3000").replace(/\/+$/, "");

if (!url || !publishableKey || !secretKey || !vapidPublic || !webhookSecret) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY or PUSH_WEBHOOK_SECRET in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-pushtest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-pushtest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);

let passed = 0;
let failed = 0;
let skipped = 0;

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A fake subscription the database accepts. The endpoint is a made-up FCM address: Part 4
// sends to it for real (Google answers with an error, which is fine).
function fakeSub(tag = crypto.randomUUID()) {
  const bytes = (n: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64url");
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/klows-push-test-${tag}`,
    p256dh: Buffer.concat([Buffer.from([4]), Buffer.from(crypto.getRandomValues(new Uint8Array(64)))]).toString("base64url"),
    auth: bytes(16),
  };
}

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

async function unitTests() {
  console.log("\nPush service addresses");
  check(
    "Chrome/Android, Firefox, Safari and Edge push services are allowed",
    [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
      "https://web.push.apple.com/QGuQ",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAD",
    ].every(isPushEndpoint),
  );
  const bad = [
    "http://fcm.googleapis.com/fcm/send/x", // not https
    "https://evil.example/fcm/send/x",
    "https://fcm.googleapis.com.evil.example/x", // looks alike
    "https://evilgoogleapis.com/x",
    "https://user:pw@fcm.googleapis.com/x", // userinfo
    "https://fcm.googleapis.com:8443/x", // another port
    "https://fcm.googleapis.com", // no path
    "javascript:alert(1)",
    `https://fcm.googleapis.com/${"x".repeat(1000)}`,
    42,
    null,
  ];
  check("anything else is refused (other sites, http, look-alikes, userinfo, ports, too long)", bad.every((e) => !isPushEndpoint(e)), bad.filter(isPushEndpoint));

  console.log("\nBrowser keys");
  const s = fakeSub("unit");
  check("a real-shaped subscription is kept", JSON.stringify(subscriptionKeys({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })) === JSON.stringify(s));
  check(
    "missing or bad keys are refused",
    subscriptionKeys({ endpoint: s.endpoint, keys: { p256dh: "short", auth: s.auth } }) === null &&
      subscriptionKeys({ endpoint: s.endpoint, keys: { p256dh: s.p256dh } }) === null &&
      subscriptionKeys({ endpoint: "https://evil.example/x", keys: { p256dh: s.p256dh, auth: s.auth } }) === null &&
      subscriptionKeys(null) === null &&
      subscriptionKeys({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: "a b c d e f g h i j k" } }) === null,
  );
  const key = vapidKeyBytes(vapidPublic!);
  check("the VAPID public key is a 65-byte P-256 point", key.length === 65 && key[0] === 4, key.length);

  console.log("\nWhat the card shows");
  const env = (over: Partial<PushEnv>): PushEnv => ({
    hasServiceWorker: true,
    hasPush: true,
    hasNotification: true,
    permission: "default",
    ios: false,
    standalone: false,
    ...over,
  });
  check("Android Chrome: the button", pushState(env({})) === "available");
  check("iPhone Safari (not from the Home Screen): Add to Home Screen first", pushState(env({ ios: true, hasPush: false })) === "ios_home_screen");
  check("iPhone from the Home Screen: the button", pushState(env({ ios: true, standalone: true })) === "available");
  check("blocked: how to allow it", pushState(env({ permission: "denied" })) === "blocked");
  check("no push in this browser: unsupported", pushState(env({ hasPush: false })) === "unsupported" && pushState(env({ hasServiceWorker: false })) === "unsupported");
  check(
    "iPhone and iPad (also iPadOS asking for the desktop site), not Android or a Mac",
    isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15", 5) &&
      isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15", 5) &&
      !isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15", 0) &&
      !isIos("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", 5),
  );
  check(
    "messages for save errors",
    pushSaveMessage({ message: "NOT_ALLOWED" }).includes("can't") &&
      pushSaveMessage({ message: "INVALID_SUBSCRIPTION" }) === PUSH_TEXT.unsupported &&
      pushSaveMessage({ message: "TypeError: fetch failed" }) === PUSH_TEXT.failed,
  );

  console.log("\nWhat is sent");
  check(
    "tags: one alert per order, one per chat, else per notification",
    pushTag({ id: 5, kind: "new_order", order_id: 1001 }) === "klows-order-1001" &&
      pushTag({ id: 6, kind: "order_status", order_id: 1001 }) === "klows-order-1001" &&
      pushTag({ id: 7, kind: "message", order_id: 1001 }) === "klows-chat-1001" &&
      pushTag({ id: 8, kind: "review", order_id: 1001 }) === "klows-n-8",
  );
  const p = pushPayload({ id: 9, kind: "order_status", title: "Order #1001", body: "Accepted.", link: "/orders/1001", order_id: 1001 });
  check("payload: title, text, link and tag (no prices, no ids beyond the link)", JSON.stringify(p) === JSON.stringify({ title: "Order #1001", body: "Accepted.", link: "/orders/1001", tag: "klows-order-1001" }), p);
  check(
    "an unsafe link becomes Home",
    pushPayload({ id: 1, kind: "review", title: "t", body: "", link: "//evil.example", order_id: null }).link === "/" &&
      pushPayload({ id: 1, kind: "review", title: "t", body: "", link: "https://evil.example", order_id: null }).link === "/",
  );
  check(
    "orders and chat are urgent for 6 h; reviews normal for 24 h",
    pushOptions("new_order").urgency === "high" && pushOptions("message").TTL === 6 * 3600 && pushOptions("review_reply").urgency === "normal" && pushOptions("review").TTL === 24 * 3600,
  );
  check("404 and 410 mean the phone's subscription is gone; others don't", subscriptionGone(404) && subscriptionGone(410) && !subscriptionGone(500) && !subscriptionGone(429) && !subscriptionGone(undefined));

  console.log("\nWebhook checks");
  const sec = "s".repeat(40);
  check("the right secret", await webhookAuthorized(`Bearer ${sec}`, sec));
  check(
    "a wrong, missing or malformed secret is refused",
    !(await webhookAuthorized(`Bearer ${sec}x`, sec)) &&
      !(await webhookAuthorized(null, sec)) &&
      !(await webhookAuthorized(sec, sec)) &&
      !(await webhookAuthorized("Bearer ", sec)),
  );
  check("no secret set on the server (or a short one): everything refused", !(await webhookAuthorized("Bearer x", undefined)) && !(await webhookAuthorized("Bearer short", "short")));
  check("the body: a positive whole id only", webhookId({ id: 12 }) === 12 && [{ id: "12" }, { id: 0 }, { id: 1.5 }, {}, null, { id: -3 }].every((b) => webhookId(b) === null));

  await serviceWorkerTests();
  proxyMatcherTests();
}

// public/sw.js in a sandbox with a fake `self`.
async function runWorker(opts: { ua?: string; clients?: { url: string; visibilityState: string; focused: boolean; navigable?: boolean }[] }) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const navigated: string[] = [];
  const focused: string[] = [];
  const clients = (opts.clients ?? []).map((c) => ({
    ...c,
    focus: async () => {
      focused.push(c.url);
    },
    ...(c.navigable === false
      ? {}
      : {
          navigate: async (to: string) => {
            navigated.push(to);
            return { url: to, focus: async () => focused.push(to) };
          },
        }),
  }));
  const self = {
    location: { origin: "https://klows.example" },
    navigator: { userAgent: opts.ua ?? "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36" },
    addEventListener: (name: string, fn: (e: unknown) => void) => {
      handlers[name] = fn;
    },
    skipWaiting: () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => clients,
      openWindow: async (u: string) => {
        opened.push(u);
      },
    },
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
      },
    },
  };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, String, Boolean, JSON });
  async function fire(name: string, event: Record<string, unknown>) {
    const waits: Promise<unknown>[] = [];
    handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  return { handlers, shown, opened, navigated, focused, fire };
}

async function serviceWorkerTests() {
  console.log("\nService worker (public/sw.js)");
  const w = await runWorker({});
  check("it handles only push and taps (plus install/activate): no fetch handler, no offline cache", !("fetch" in w.handlers) && "push" in w.handlers && "notificationclick" in w.handlers);
  const data = (obj: unknown) => ({ data: { json: () => obj } });
  await w.fire("push", data({ title: "New order #1001", body: "Juan D. · 2 items", link: "/vendor/orders/1001", tag: "klows-order-1001" }));
  const a = w.shown[0];
  check(
    "a push shows the alert: title, text, tag, the Klows icons and its link",
    a?.title === "New order #1001" &&
      a.options.body === "Juan D. · 2 items" &&
      a.options.tag === "klows-order-1001" &&
      a.options.renotify === true &&
      a.options.icon === "/icons/icon-192.png" &&
      a.options.badge === "/icons/badge-96.png" &&
      (a.options.data as { link: string }).link === "/vendor/orders/1001",
    a,
  );
  for (const link of ["https://evil.example/x", "//evil.example", "/\\evil.example", "javascript:alert(1)", 5]) {
    const x = await runWorker({});
    await x.fire("push", data({ title: "t", link }));
    check(`an unsafe link (${String(link)}) opens Home`, (x.shown[0]?.options.data as { link: string })?.link === "/");
  }
  const bad = await runWorker({});
  await bad.fire("push", { data: { json: () => JSON.parse("{not json") } });
  check("a push it can't read still shows \"Klows\" (browsers require an alert)", bad.shown[0]?.title === "Klows");

  const front = await runWorker({ clients: [{ url: "https://klows.example/vendor", visibilityState: "visible", focused: true }] });
  await front.fire("push", data({ title: "t", link: "/vendor/orders/1" }));
  check("Klows open and in front: no phone alert (the in-app toast shows it)", front.shown.length === 0);
  const back = await runWorker({ clients: [{ url: "https://klows.example/vendor", visibilityState: "hidden", focused: false }] });
  await back.fire("push", data({ title: "t", link: "/vendor/orders/1" }));
  check("Klows open in the background: the alert shows", back.shown.length === 1);
  const safari = await runWorker({
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1",
    clients: [{ url: "https://klows.example/orders", visibilityState: "visible", focused: true }],
  });
  await safari.fire("push", data({ title: "t", link: "/orders/1" }));
  check("Safari (iPhone) always shows it (it stops pushes that show nothing)", safari.shown.length === 1);

  const click = (link: unknown) => ({ notification: { data: { link }, close: () => undefined } });
  const tab = await runWorker({ clients: [{ url: "https://klows.example/vendor", visibilityState: "hidden", focused: false }] });
  await tab.fire("notificationclick", click("/vendor/orders/1001"));
  check(
    "tapping it moves the open Klows tab to the page and brings it to the front",
    tab.navigated.join() === "https://klows.example/vendor/orders/1001" && tab.focused.includes("https://klows.example/vendor/orders/1001") && tab.opened.length === 0,
    tab,
  );
  const none = await runWorker({});
  await none.fire("notificationclick", click("/orders/1001#rate"));
  check("no Klows tab open: it opens the page", none.opened.join() === "https://klows.example/orders/1001#rate");
  const stuck = await runWorker({ clients: [{ url: "https://klows.example/", visibilityState: "hidden", focused: false, navigable: false }] });
  await stuck.fire("notificationclick", click("/orders/1"));
  check("a tab it can't move: it opens the page in a new window (once)", stuck.opened.join() === "https://klows.example/orders/1");
  const evil = await runWorker({});
  await evil.fire("notificationclick", click("https://evil.example/"));
  check("a tap never opens another site", evil.opened.join() === "https://klows.example/");
}

function proxyMatcherTests() {
  console.log("\nProxy (src/proxy.ts)");
  const src = readFileSync("src/proxy.ts", "utf8");
  const m = src.match(/"(\/\(\(\?!.*\)\.\*\))"/);
  if (!m) {
    check("found the matcher", false);
    return;
  }
  const re = new RegExp(`^${JSON.parse(`"${m[1]}"`)}$`);
  check(
    "the service worker, manifest, icons and /api/push skip the login proxy",
    ["/sw.js", "/manifest.webmanifest", "/api/push", "/icons/icon-192.png", "/apple-icon.png"].every((p) => !re.test(p)),
  );
  check("pages still go through it", ["/account", "/vendor/store", "/", "/api/push/x", "/sw.jsx"].every((p) => re.test(p)));
}

// ---------------------------------------------------------------------------
// Part 2: database tests
// ---------------------------------------------------------------------------

type TestUser = { id: string; email: string; client: SupabaseClient };
const testUserIds: string[] = [];
const deletedProfileIds: string[] = [];

async function makeUser(name: string, role: "customer" | "vendor" = "customer"): Promise<TestUser> {
  const email = `${name}-${Date.now()}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Push ${name}`, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  testUserIds.push(created.data.user.id);
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: created.data.user.id, email, client };
}

function save(u: TestUser, s: { endpoint: string; p256dh: string; auth: string }) {
  return u.client.rpc("save_push_subscription", { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth });
}

async function subsOf(userId: string) {
  return must(await admin.from("push_subscriptions").select("id, endpoint, created_at").eq("user_id", userId).order("id"), "subs");
}

async function addNotification(userId: string, over: Record<string, unknown> = {}) {
  return must(
    await admin
      .from("notifications")
      .insert({ user_id: userId, kind: "order_status", title: "Order #1001", body: "Accepted.", link: "/orders/1001", ...over })
      .select("id")
      .single(),
    "notification",
  ).id as number;
}

async function databaseTests(): Promise<{ notifId: number; readId: number }> {
  console.log("\nsave_push_subscription() and RLS");
  const ana = await makeUser("ana");
  const ben = await makeUser("ben", "vendor");
  const s1 = fakeSub();

  const r1 = await save(ana, s1);
  check("a customer saves this phone's subscription", !r1.error && typeof r1.data === "number", r1.error);
  const r1b = await save(ana, s1);
  check("saving the same phone again keeps one row", !r1b.error && (await subsOf(ana.id)).length === 1);
  const own = await ana.client.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth, created_at");
  check("you read your own row", !own.error && own.data?.length === 1 && own.data[0].endpoint === s1.endpoint, own.error);
  const other = await ben.client.from("push_subscriptions").select("id");
  check("another user reads none of it", !other.error && other.data?.length === 0, other);

  const ins = await ana.client.from("push_subscriptions").insert({ user_id: ana.id, ...fakeSub() });
  check("no direct insert (only the function adds rows)", !!ins.error, ins);
  const forged = await ana.client.from("push_subscriptions").insert({ user_id: ben.id, ...fakeSub() });
  check("…and no forged user_id either", !!forged.error);
  const upd = await ana.client.from("push_subscriptions").update({ endpoint: fakeSub().endpoint }).eq("endpoint", s1.endpoint);
  check("no update", !!upd.error, upd);
  const del = await ben.client.from("push_subscriptions").delete().eq("endpoint", s1.endpoint).select("id");
  check("another user can't delete it", !del.error && del.data?.length === 0 && (await subsOf(ana.id)).length === 1, del);

  const anon = createClient(url!, publishableKey!, noSession);
  const anonRead = await anon.from("push_subscriptions").select("id");
  check("logged out: reads nothing", !!anonRead.error || anonRead.data?.length === 0);
  const anonSave = await anon.rpc("save_push_subscription", { p_endpoint: s1.endpoint, p_p256dh: s1.p256dh, p_auth: s1.auth });
  check("logged out: can't save", !!anonSave.error && (await subsOf(ana.id)).length === 1, anonSave.error?.message);

  const badInputs: [string, { endpoint: string; p256dh: string; auth: string }][] = [
    ["another site", { ...fakeSub(), endpoint: "https://evil.example/push/1" }],
    ["http", { ...fakeSub(), endpoint: "http://fcm.googleapis.com/fcm/send/x" }],
    ["a look-alike host", { ...fakeSub(), endpoint: "https://fcm.googleapis.com.evil.example/x" }],
    ["too long", { ...fakeSub(), endpoint: `https://fcm.googleapis.com/fcm/send/${"x".repeat(1000)}` }],
    ["a short key", { ...fakeSub(), p256dh: "abc" }],
    ["a bad auth key", { ...fakeSub(), auth: "has spaces in it !!" }],
  ];
  for (const [what, sub] of badInputs) {
    const r = await save(ben, sub);
    check(`refused: ${what} (INVALID_SUBSCRIPTION)`, r.error?.message === "INVALID_SUBSCRIPTION", r.error?.message ?? r.data);
  }
  check("…and none of them was saved", (await subsOf(ben.id)).length === 0);

  console.log("\nA shared phone");
  const moved = await save(ben, s1);
  const anaNow = await subsOf(ana.id);
  const benNow = await subsOf(ben.id);
  check(
    "another account saving the same phone takes it over (the first account's alerts stop there)",
    !moved.error && anaNow.length === 0 && benNow.length === 1 && benNow[0].endpoint === s1.endpoint,
    { moved: moved.error, anaNow, benNow },
  );
  const own2 = await ben.client.from("push_subscriptions").delete().eq("endpoint", s1.endpoint).select("id");
  check("you can delete your own row (Turn off / Log out)", !own2.error && own2.data?.length === 1 && (await subsOf(ben.id)).length === 0, own2);

  console.log("\nAt most 10 phones per account");
  const many = Array.from({ length: 12 }, (_, i) => fakeSub(`many-${i}-${crypto.randomUUID()}`));
  for (const s of many) {
    must(await save(ana, s), "save many");
    await sleep(5);
  }
  const kept = await subsOf(ana.id);
  check(
    "12 phones: the newest 10 are kept",
    kept.length === 10 && !kept.some((k) => k.endpoint === many[0].endpoint || k.endpoint === many[1].endpoint) && kept.some((k) => k.endpoint === many[11].endpoint),
    kept.length,
  );

  console.log("\nSuspended and deleted accounts");
  const cara = await makeUser("cara");
  must(await save(cara, fakeSub()), "cara save");
  must(await admin.from("profiles").update({ suspended_at: new Date().toISOString() }).eq("id", cara.id), "suspend");
  const suspendedSave = await save(cara, fakeSub());
  check("a suspended account can't save a subscription (NOT_ALLOWED)", suspendedSave.error?.message === "NOT_ALLOWED", suspendedSave.error?.message);
  must(await admin.from("profiles").update({ suspended_at: null }).eq("id", cara.id), "unsuspend");

  const delRes = await admin.rpc("delete_account", { p_user_id: cara.id });
  if (!delRes.error) deletedProfileIds.push(cara.id);
  check("delete_account() works for the test account", !delRes.error, delRes.error?.message);
  check("a deleted account's subscriptions are removed", (await subsOf(cara.id)).length === 0);
  const deletedSave = await save(cara, fakeSub());
  check("a deleted account's leftover login can't save one (NOT_ALLOWED)", deletedSave.error?.message === "NOT_ALLOWED", deletedSave.error?.message);

  console.log("\nsendPushFor() with a fake sender");
  // Dan's notifications are added BEFORE his phones, so the database trigger never sends
  // them for real (it sends only to users with phones); sendPushFor() is called directly.
  const dan = await makeUser("dan", "vendor");
  const notifId = await addNotification(dan.id, {
    kind: "new_order",
    title: "New order #1001",
    body: "Juan D. · 2 items · Pickup · ASAP",
    link: "/vendor/orders/1001",
  });
  const readId = await addNotification(dan.id, { read_at: new Date().toISOString() });
  const ok = fakeSub("ok");
  const gone = fakeSub("gone");
  const gone404 = fakeSub("gone404");
  const flaky = fakeSub("flaky");
  for (const s of [ok, gone, gone404, flaky]) must(await save(dan, s), "dan save");
  const anaBefore = (await subsOf(ana.id)).length;

  const calls: { target: PushTarget; payload: string; options: { TTL: number; urgency: string } }[] = [];
  const fake: PushSender = async (target, payload, options) => {
    calls.push({ target, payload, options });
    const code = target.endpoint === gone.endpoint ? 410 : target.endpoint === gone404.endpoint ? 404 : target.endpoint === flaky.endpoint ? 500 : 201;
    if (code >= 400) throw Object.assign(new Error(`push service said ${code}`), { statusCode: code });
    return { statusCode: code };
  };
  const res = await sendPushFor(admin, notifId, fake);
  check("sent to each of that user's phones (and nobody else's)", calls.length === 4 && calls.every((c) => [ok, gone, gone404, flaky].some((s) => s.endpoint === c.target.endpoint)), calls.length);
  const payload = JSON.parse(calls[0]?.payload ?? "{}");
  check(
    // (This row has no order_id, so its tag is its own; the order tags are in Part 1.)
    "the payload: title, text, link and tag",
    payload.title === "New order #1001" &&
      payload.body === "Juan D. · 2 items · Pickup · ASAP" &&
      payload.link === "/vendor/orders/1001" &&
      payload.tag === `klows-n-${notifId}`,
    payload,
  );
  check("the phone's keys go to the sender", calls.find((c) => c.target.endpoint === ok.endpoint)?.target.keys.p256dh === ok.p256dh);
  check("a new order is urgent", calls[0]?.options.urgency === "high" && calls[0]?.options.TTL === 6 * 3600);
  check("result: 1 sent, 2 gone, 1 failed", res.status === "sent" && res.sent === 1 && res.gone === 2 && res.failed === 1, res);
  const danNow = (await subsOf(dan.id)).map((s) => s.endpoint).sort();
  check("410 and 404 phones are removed; a 500 phone is kept for next time", JSON.stringify(danNow) === JSON.stringify([flaky.endpoint, ok.endpoint].sort()), danNow);
  check("other users' phones are untouched", (await subsOf(ana.id)).length === anaBefore);

  calls.length = 0;
  const readRes = await sendPushFor(admin, readId, fake);
  check("an already read notification is not sent", readRes.status === "skipped" && calls.length === 0, readRes);
  const unknown = await sendPushFor(admin, 2_000_000_000, fake);
  check("an unknown id sends nothing", unknown.status === "skipped" && calls.length === 0);

  // Part 3 uses Dan's two notifications with NO phones (so nothing is really sent).
  must(await admin.from("push_subscriptions").delete().eq("user_id", dan.id), "dan clear");
  return { notifId, readId };
}

// ---------------------------------------------------------------------------
// Part 3: the running app
// ---------------------------------------------------------------------------

async function appTests(ids: { notifId: number; readId: number }) {
  console.log(`\n/api/push and the app files (${APP})`);
  try {
    await fetch(`${APP}/`, { redirect: "manual", signal: AbortSignal.timeout(15000) });
  } catch {
    check(`the app is running at ${APP} (start it with npm run dev or next start)`, false);
    return;
  }
  const post = (body: unknown, auth?: string) =>
    fetch(`${APP}/api/push`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  const noAuth = await post({ id: ids.notifId });
  check("no secret: 401", noAuth.status === 401, noAuth.status);
  const wrong = await post({ id: ids.notifId }, `Bearer ${webhookSecret}x`);
  check("a wrong secret: 401", wrong.status === 401, wrong.status);
  const badBody = await post("{nope", `Bearer ${webhookSecret}`);
  const badId = await post({ id: "1" }, `Bearer ${webhookSecret}`);
  check("a bad body: 400", badBody.status === 400 && badId.status === 400, [badBody.status, badId.status]);
  const good = await post({ id: ids.notifId }, `Bearer ${webhookSecret}`);
  const goodJson = await good.json().catch(() => null);
  check(
    "the right secret and a real notification: sent (to nobody: no phones)",
    good.status === 200 && goodJson?.id === ids.notifId && goodJson?.status === "sent" && goodJson?.sent === 0,
    [good.status, goodJson],
  );
  const read = await post({ id: ids.readId }, `Bearer ${webhookSecret}`);
  const readJson = await read.json().catch(() => null);
  check("a read notification: skipped", read.status === 200 && readJson?.status === "skipped", [read.status, readJson]);
  const getPush = await fetch(`${APP}/api/push`, { redirect: "manual" });
  check("GET /api/push isn't a thing (405)", getPush.status === 405, getPush.status);

  const sw = await fetch(`${APP}/sw.js`, { redirect: "manual" });
  check("/sw.js is served without a login", sw.status === 200 && /javascript/.test(sw.headers.get("content-type") ?? ""), [sw.status, sw.headers.get("content-type")]);
  const man = await fetch(`${APP}/manifest.webmanifest`, { redirect: "manual" });
  const manJson = await man.json().catch(() => null);
  check(
    "the manifest: standalone, start at /, 192 and 512 icons and a maskable one",
    man.status === 200 &&
      manJson?.display === "standalone" &&
      manJson?.start_url === "/" &&
      ["192x192", "512x512"].every((s) => manJson.icons.some((i: { sizes: string }) => i.sizes === s)) &&
      manJson.icons.some((i: { purpose?: string }) => i.purpose === "maskable"),
    [man.status, manJson],
  );
  for (const icon of ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/icons/badge-96.png", "/apple-icon.png"]) {
    const r = await fetch(`${APP}${icon}`, { redirect: "manual" });
    check(`${icon} is served`, r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/png"), r.status);
  }
  const home = await fetch(`${APP}/login`);
  const html = await home.text();
  check("pages link the manifest and the iPhone icon", html.includes('rel="manifest"') && html.includes("apple-touch-icon"));
}

// ---------------------------------------------------------------------------
// Part 4: the trigger calls the deployed /api/push (only when Vault is set up)
// ---------------------------------------------------------------------------

function sql<T = Record<string, unknown>>(query: string): T[] {
  const file = join(tmpdir(), `klows-push-${crypto.randomUUID()}.sql`);
  writeFileSync(file, query);
  try {
    const out = execFileSync("npx", ["supabase", "db", "query", "--remote", "--read-only", "--output-format", "json", "-f", file], {
      shell: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60000,
    });
    const json = JSON.parse(out.slice(out.indexOf("{")));
    return (json.rows ?? []) as T[];
  } finally {
    rmSync(file, { force: true });
  }
}

async function triggerTests() {
  console.log("\nThe database trigger (pg_net -> /api/push)");
  let configured = false;
  try {
    configured = Number(sql<{ n: number }>("select count(*)::int as n from vault.secrets where name in ('klows_push_url', 'klows_push_secret')")[0]?.n) === 2;
  } catch (e) {
    check("read-only query through the Supabase CLI works", false, e instanceof Error ? e.message.slice(0, 300) : e);
    return;
  }
  if (!configured) {
    skipped++;
    console.log("  SKIP  Vault secrets klows_push_url / klows_push_secret aren't set yet, so the database sends nothing. Set them up (see CLAUDE.md, Step 15b) and run again.");
    return;
  }
  const since = new Date().toISOString();
  const eve = await makeUser("eve");
  const sub = fakeSub("trigger");
  must(await save(eve, sub), "eve save");
  const n1 = await addNotification(eve.id, { title: "Order #1001", body: "Push trigger test." });

  // pg_net keeps each answer (status and body) for a few hours; our route answers {"id":<id>,...}.
  const answersFor = (id: number) =>
    sql<{ status_code: number; content: string }>(
      `select status_code, content from net._http_response where created >= '${since}' and content like '{"id":${Number(id)},%'`,
    );
  async function waitFor(id: number, count: number, ms = 45000) {
    const until = Date.now() + ms;
    let rows: { status_code: number; content: string }[] = [];
    while (Date.now() < until) {
      rows = answersFor(id);
      if (rows.length >= count) break;
      await sleep(3000);
    }
    return rows;
  }

  const first = await waitFor(n1, 1);
  if (first.length === 0) {
    const errors = sql<{ status_code: number; error_msg: string; content: string }>(
      `select status_code, error_msg, left(content, 200) as content from net._http_response where created >= '${since}' order by id desc limit 5`,
    );
    check("a new notification makes the database call /api/push", false, errors);
    return;
  }
  check("a new notification makes the database call /api/push (200, sent)", first[0].status_code === 200 && /"status":"sent"/.test(first[0].content), first[0]);

  // The made-up phone may have been removed (Google said it's gone): put it back.
  must(await save(eve, sub), "eve save again");
  must(await admin.from("notifications").update({ created_at: new Date().toISOString(), body: "Second message" }).eq("id", n1), "bump");
  const second = await waitFor(n1, 2);
  check("a grouped chat update (created_at moved) calls it again", second.length >= 2, second.length);

  must(await save(eve, sub), "eve save once more");
  must(await admin.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n1), "read");
  await sleep(12000);
  const third = answersFor(n1);
  check("marking it read doesn't call it", third.length === second.length, third.length);

  const lonely = await makeUser("finn");
  const n2 = await addNotification(lonely.id);
  await sleep(10000);
  check("a user with no phones: no call at all", answersFor(n2).length === 0);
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
  // A "Deleted user" profile stays when its login is deleted (Step 18): remove it too.
  if (deletedProfileIds.length) must(await admin.from("profiles").delete().in("id", deletedProfileIds), "deleted profiles");
}

async function main() {
  await unitTests();
  const ids = await databaseTests();
  await appTests(ids);
  await triggerTests();
}

main()
  .catch((error) => {
    failed++;
    console.error("\nTest run stopped:", error instanceof Error ? error.message : error);
  })
  .finally(async () => {
    try {
      await deleteTestUsers();
      if (testUserIds.length) {
        const { count: subs } = await admin.from("push_subscriptions").select("id", { count: "exact", head: true }).in("user_id", testUserIds);
        const { count: profiles } = await admin.from("profiles").select("id", { count: "exact", head: true }).in("id", testUserIds);
        check("cleanup: the test users, profiles and subscriptions are gone", subs === 0 && profiles === 0, { subs, profiles });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ""}`);
    process.exit(failed === 0 ? 0 : 1);
  });
