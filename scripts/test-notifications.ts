// Notifications test (Step 15). Run with: npm run test:notifications
//
// Part 1 (unit): the rules in src/lib/notifications.ts (which rows get a toast, the grouped
//   chat row's new toast per message, no toast inside that chat, the tab title "(N) …",
//   which rows count as read on their page, safe links, the bell's number, "5 min ago").
// Part 2 (database): the triggers create the right notification for the right person with
//   the right link (new order -> vendor with "ASAP" / "For 3:00 PM"; every status change ->
//   customer; a customer cancel -> vendor; chat -> the other person; review -> vendor;
//   reply -> customer), never for your own action; chat notifications are grouped (one
//   unread per user per order, count + latest text + moves to the top, a new row once read);
//   RLS, grants and the trigger (only your own rows, no insert, no delete, only read_at,
//   set once); mark_notifications_read(); scripts with the secret key create none; Realtime
//   sends the recipient INSERT and grouped UPDATE events and a third user nothing.
//   Uses ONLY its own throwaway users and stores (@klows-notiftest.test), far from the demo
//   stores, and deletes everything at the end, even when a check fails or the run stops.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup (and the "scripts create none" check).

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  NOTIFICATION_COLUMNS,
  badgeText,
  linkPath,
  loadNotifications,
  markNotificationsReadWith,
  markedRead,
  onPage,
  safeLink,
  seenOnPage,
  timeAgo,
  titleWithCount,
  toastKey,
  toastsToShow,
  wantsSound,
  type Notification,
} from "../src/lib/notifications.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-notiftest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-notiftest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
// In the South Atlantic, far from every demo store (and from the other tests' spots).
const SPOT = { lat: -45, lng: -20 };
const OTHER_SPOT = { lat: -45.2, lng: -20.2 };

// The stores use a time zone where it is mid-day right now, so place_order() is inside the
// hours and "today" can't change during the run.
const ZONES = [
  "Asia/Manila", "America/New_York", "Europe/London", "America/Los_Angeles", "Asia/Tokyo",
  "Asia/Kolkata", "Europe/Berlin", "America/Sao_Paulo", "Pacific/Auckland", "Asia/Dubai",
  "America/Chicago", "Australia/Sydney", "Pacific/Honolulu", "Asia/Bangkok",
];
function localHour(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? 0);
  return get("hour") + get("minute") / 60;
}
const STORE_TZ = (() => {
  const now = new Date();
  const zone = ZONES.find((z) => localHour(now, z) >= 9 && localHour(now, z) < 15);
  if (!zone) throw new Error("No test time zone is at mid-day right now");
  return zone;
})();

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// The database allows about 1 chat message per second per person per order.
const GAP = 1100;

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function n(id: number, kind: Notification["kind"], link: string, created_at: string, read = false): Notification {
  return { id, kind, title: `t${id}`, body: "", link, order_id: 1001, message_count: 1, created_at, read_at: read ? created_at : null };
}

function unitTests() {
  console.log("\nLinks");
  check("an app path is opened", safeLink("/orders/1001") === "/orders/1001" && safeLink("/orders/1001#rate") === "/orders/1001#rate");
  check(
    "anything else is not (another site, //, backslash, empty)",
    [`https://evil.example`, "//evil.example", "/\\evil.example", "", "orders/1"].every((l) => safeLink(l) === null),
  );
  check(
    "the page part of a link",
    linkPath("/orders/1001#rate") === "/orders/1001" &&
      linkPath("/vendor/reviews?f=new") === "/vendor/reviews" &&
      linkPath("/orders/1001/") === "/orders/1001" &&
      linkPath("//evil") === "",
  );
  check(
    "on its page: the order, the review reply on the order page; not the chat from the order page",
    onPage(n(1, "order_status", "/orders/1001", ""), "/orders/1001") &&
      onPage(n(2, "review_reply", "/orders/1001#rate", ""), "/orders/1001") &&
      !onPage(n(3, "message", "/orders/1001/chat", ""), "/orders/1001") &&
      !onPage(n(4, "order_status", "/orders/1001", ""), "/orders/10011"),
  );

  console.log("\nToasts");
  const t0 = "2026-12-01T05:00:00.000Z";
  const t1 = "2026-12-01T05:01:00.000Z";
  const t2 = "2026-12-01T05:02:00.000Z";
  const seen = new Set([toastKey(n(1, "new_order", "/vendor/orders/1001", t0))]);
  const list = [
    n(3, "order_status", "/orders/1003", t2),
    n(2, "new_order", "/vendor/orders/1002", t1),
    n(1, "new_order", "/vendor/orders/1001", t0),
    n(9, "order_status", "/orders/1009", t1, true),
  ];
  const due = toastsToShow(list, seen, "/vendor");
  check("unseen unread rows get a toast, oldest first; seen and read ones don't", due.map((x) => x.id).join() === "2,3", due.map((x) => x.id));
  const chat = n(5, "message", "/vendor/orders/1005/chat", t0);
  const chatSeen = new Set([toastKey(chat)]);
  const chatAgain = { ...chat, created_at: t1, message_count: 2 };
  check("a grouped chat row gets a new toast for each new message", toastsToShow([chatAgain], chatSeen, "/vendor").length === 1);
  check("…but not while you are in that chat", toastsToShow([chatAgain], chatSeen, "/vendor/orders/1005/chat").length === 0);
  check("…and it does on the order page (not the chat)", toastsToShow([chatAgain], chatSeen, "/vendor/orders/1005").length === 1);
  check(
    "a status change toasts even on its order page (the demo's Accept toast)",
    toastsToShow([n(6, "order_status", "/orders/1006", t0)], new Set(), "/orders/1006").length === 1,
  );
  check("the key changes with the time, not only the id", toastKey(chat) !== toastKey(chatAgain));

  console.log("\nRead on its page");
  check(
    "unread rows whose page you are on count as read",
    seenOnPage([n(1, "order_status", "/orders/1001", t0), n(2, "order_status", "/orders/1001", t0, true), n(3, "message", "/orders/1001/chat", t0)], "/orders/1001").join() === "1",
  );
  const data = { list: [n(1, "new_order", "/a", t0), n(2, "new_order", "/b", t0), n(3, "new_order", "/c", t0, true)], unread: 2 };
  const one = markedRead(data, [2], t1);
  check("marking one read: it shows read, the count drops by one", one.unread === 1 && !!one.list[1].read_at && !one.list[0].read_at);
  const all = markedRead(data, null, t1);
  check("marking all read: none unread", all.unread === 0 && all.list.every((x) => !!x.read_at));
  check("an already read row keeps its time", all.list[2].read_at === t0);

  console.log("\nTab title and bell");
  check("(3) in front of the title", titleWithCount("Orders · Klows", 3) === "(3) Orders · Klows");
  check("a new count replaces the old one", titleWithCount("(3) Orders · Klows", 5) === "(5) Orders · Klows");
  check("none unread: no number", titleWithCount("(3) Klows", 0) === "Klows" && titleWithCount("Klows", 0) === "Klows");
  check("over 99", titleWithCount("Klows", 150) === "(99+) Klows" && titleWithCount("(99+) Klows", 2) === "(2) Klows");
  check("bell number", badgeText(7) === "7" && badgeText(100) === "99+");

  console.log("\nSound and times");
  check("only a new order beeps", wantsSound({ kind: "new_order" }) && !wantsSound({ kind: "order_status" }) && !wantsSound({ kind: "message" }));
  const now = new Date("2026-12-01T12:00:00Z");
  check(
    "Just now / min / h / date",
    timeAgo("2026-12-01T11:59:30Z", now) === "Just now" &&
      timeAgo("2026-12-01T11:55:00Z", now) === "5 min ago" &&
      timeAgo("2026-12-01T09:00:00Z", now) === "3 h ago" &&
      /Nov 29/.test(timeAgo("2026-11-29T09:00:00Z", now, "Asia/Manila")),
  );
}

// ---------------------------------------------------------------------------
// Part 2: database tests
// ---------------------------------------------------------------------------

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        // FK cascades remove the profile, store, orders, messages, reviews and notifications.
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

type TestUser = { id: string; client: SupabaseClient };
const testUserIds: string[] = [];

async function makeUser(name: string, fullName: string, role: "customer" | "vendor"): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: fullName, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  testUserIds.push(created.data.user.id);
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  await client.realtime.setAuth(signIn.data.session.access_token);
  return { id: created.data.user.id, client };
}

const testStoreIds: string[] = [];

async function makeStore(owner: TestUser, name: string, spot: { lat: number; lng: number }) {
  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: owner.id,
        name,
        country_code: "PH",
        timezone: STORE_TZ,
        location: `SRID=4326;POINT(${spot.lng} ${spot.lat})`,
        pickup_address: "12 Test Street",
        offers_pickup: true,
        offers_delivery: true,
        min_order: 0,
        prep_minutes: 15,
        is_open: true,
        daily_capacity: 50,
      })
      .select("id")
      .single(),
    `insert ${name}`,
  );
  testStoreIds.push(store.id);
  must(
    await admin
      .from("operating_hours")
      .insert([0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: store.id, day_of_week: d, opens: "00:00", closes: "23:59:59" }))),
    "insert hours",
  );
  const product = must(
    await admin.from("products").insert({ vendor_id: store.id, name: "Test silog", price: 90, category: "rice", emoji: "🍳" }).select("id").single(),
    "insert product",
  );
  return { id: store.id as string, productId: product.id as string };
}

const code = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

async function placeOrder(customer: TestUser, store: { id: string; productId: string }, qty: number, readyAt: Date | null = null) {
  const res = await customer.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: store.productId, qty }],
    p_delivery_address: null,
    p_note: null,
    p_ready_at: readyAt ? readyAt.toISOString() : null,
  });
  if (res.error) throw new Error(`place_order: ${res.error.message}`);
  return Number(res.data);
}

async function setStatus(who: TestUser, orderId: number, status: string, reason?: string) {
  const res = await who.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: status, p_reason: reason ?? null });
  if (res.error) throw new Error(`${status}: ${res.error.message}`);
}

async function send(who: TestUser, orderId: number, body: string) {
  const res = await who.client.rpc("send_message", { p_order_id: orderId, p_body: body });
  if (res.error) throw new Error(`send_message: ${res.error.message}`);
}

// Everything a user can read of their own (as that user).
async function mine(who: TestUser): Promise<Notification[]> {
  const res = await who.client.from("notifications").select(NOTIFICATION_COLUMNS).order("id");
  return must(res, "read notifications") as Notification[];
}

// Every row for a user, read with the secret key.
async function allFor(userId: string): Promise<Notification[]> {
  return must(await admin.from("notifications").select(NOTIFICATION_COLUMNS).eq("user_id", userId).order("id"), "admin read") as Notification[];
}

async function waitFor(fn: () => boolean | Promise<boolean>, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(150);
  }
  return fn();
}

// Subscribe the way useLive() does and wait for the "system ok" message.
async function listen(client: SupabaseClient) {
  const events: { at: number; type: string; row: Record<string, unknown> }[] = [];
  let ready!: () => void;
  const isReady = new Promise<void>((resolve, reject) => {
    ready = resolve;
    setTimeout(() => reject(new Error("Realtime did not connect in 15 s")), 15000);
  });
  const channel = client
    .channel(`test:${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, (p) => {
      const payload = p as unknown as { eventType: string; new: Record<string, unknown> };
      events.push({ at: Date.now(), type: payload.eventType, row: payload.new });
    })
    .on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === "postgres_changes" && payload.status === "ok") ready();
    })
    .subscribe();
  await isReady;
  return { events, stop: () => client.removeChannel(channel) };
}

function clock(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
}

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const vendor = await makeUser("vendor", "Vendor Owner", "vendor");
  const otherVendor = await makeUser("othervendor", "Other Owner", "vendor");
  const juan = await makeUser("juan", "Juan Dela Cruz", "customer");
  const maria = await makeUser("maria", "Maria Santos", "customer");
  const anon = createClient(url!, publishableKey!, noSession);
  const store = await makeStore(vendor, "Notif Kitchen", SPOT);
  await makeStore(otherVendor, "Other Notif Kitchen", OTHER_SPOT);
  console.log(`\n(store time zone: ${STORE_TZ})`);

  console.log("\nNew order -> the vendor");
  const vendorLive = await listen(vendor.client);
  const mariaLive = await listen(maria.client);
  const placedAt = Date.now();
  const a = await placeOrder(juan, store, 2);
  const gotLive = await waitFor(() => vendorLive.events.some((e) => e.type === "INSERT" && e.row.kind === "new_order"));
  const ev = vendorLive.events.find((e) => e.row.kind === "new_order");
  check(`the vendor gets it live (${ev ? ev.at - placedAt : "-"} ms)`, gotLive);
  const vNew = (await mine(vendor)).filter((x) => x.kind === "new_order" && x.order_id === a);
  check("one new_order notification for the vendor", vNew.length === 1, vNew);
  check(`title "New order #${a}"`, vNew[0]?.title === `New order #${a}`, vNew[0]?.title);
  check(
    'body "Juan D. · 2 items · Pickup · ASAP"',
    vNew[0]?.body === "Juan D. · 2 items · Pickup · ASAP",
    vNew[0]?.body,
  );
  check("link to the vendor's order page", vNew[0]?.link === `/vendor/orders/${a}`);
  check("unread, count 1", vNew[0]?.read_at === null && vNew[0]?.message_count === 1);
  check("the customer gets nothing for their own order", (await mine(juan)).length === 0);

  // A requested time later today: now + 1 hour, rounded up to 15 minutes.
  const later = new Date(Math.ceil((Date.now() + 3600_000) / 900_000) * 900_000);
  const b = await placeOrder(juan, store, 1, later);
  const vB = (await allFor(vendor.id)).find((x) => x.order_id === b && x.kind === "new_order");
  check(
    `a requested time shows in the store's zone: "1 item · Pickup · For ${clock(later, STORE_TZ)}"`,
    vB?.body === `Juan D. · 1 item · Pickup · For ${clock(later, STORE_TZ)}`,
    vB?.body,
  );

  console.log("\nStatus changes -> the customer");
  await setStatus(vendor, a, "accepted");
  await setStatus(vendor, a, "preparing");
  await setStatus(vendor, a, "ready_for_pickup");
  await setStatus(vendor, a, "completed");
  const jA = (await mine(juan)).filter((x) => x.order_id === a);
  check("one notification per status change (4)", jA.length === 4 && jA.every((x) => x.kind === "order_status"), jA);
  check(
    "the texts",
    jA[0]?.body === "Notif Kitchen accepted your order." &&
      jA[1]?.body === "Notif Kitchen is preparing your order." &&
      jA[2]?.body === "Your order is ready for pickup." &&
      jA[3]?.body === "Your order is complete. How was it? Rate your order.",
    jA.map((x) => x.body),
  );
  check(`title "Order #${a}", link to the customer's order page`, jA.every((x) => x.title === `Order #${a}` && x.link === `/orders/${a}`));
  check(
    "the vendor gets nothing for their own changes",
    (await allFor(vendor.id)).filter((x) => x.order_id === a).length === 1,
  );

  await setStatus(vendor, b, "declined", "Too far");
  const jB = (await allFor(juan.id)).filter((x) => x.order_id === b);
  check("declined, with the reason", jB.length === 1 && jB[0].body === "Notif Kitchen declined your order: Too far.", jB.map((x) => x.body));

  const c = await placeOrder(juan, store, 1);
  await setStatus(vendor, c, "accepted");
  await setStatus(vendor, c, "cancelled", "No capacity left");
  const jC = (await allFor(juan.id)).filter((x) => x.order_id === c);
  check(
    "cancelled by the vendor, with the reason",
    jC.at(-1)?.body === "Notif Kitchen cancelled your order: No capacity left.",
    jC.map((x) => x.body),
  );

  const d = await placeOrder(juan, store, 1);
  const juanBefore = (await allFor(juan.id)).length;
  await setStatus(juan, d, "cancelled", "Changed my mind");
  const vD = (await allFor(vendor.id)).filter((x) => x.order_id === d);
  check(
    "a customer cancel -> the vendor",
    vD.length === 2 && vD[1].kind === "order_status" && vD[1].title === `Order #${d} cancelled` && vD[1].body === "Juan D. cancelled the order." && vD[1].link === `/vendor/orders/${d}`,
    vD,
  );
  check("…and nothing to the customer who cancelled", (await allFor(juan.id)).length === juanBefore);

  console.log("\nChat -> the other person, grouped");
  const e = await placeOrder(juan, store, 1);
  await setStatus(vendor, e, "accepted");
  const vendorChatBefore = vendorLive.events.length;
  await send(juan, e, "Hello po");
  await sleep(GAP);
  await send(juan, e, "Less spicy please");
  await sleep(GAP);
  const long = "Extra rice if possible, and please wrap it well because I am bringing it to the office " + "x".repeat(60);
  await send(juan, e, long);
  let vChat = (await mine(vendor)).filter((x) => x.kind === "message" && x.order_id === e);
  check("3 messages -> one unread notification", vChat.length === 1, vChat);
  check('title "Juan D.: 3 new messages", count 3', vChat[0]?.title === "Juan D.: 3 new messages" && vChat[0]?.message_count === 3, vChat[0]);
  check("body = the latest message, shortened to 100 characters with …", vChat[0]?.body === long.slice(0, 99).trimEnd() + "…" && vChat[0]?.body.length <= 100, vChat[0]?.body);
  check("link to the vendor's chat", vChat[0]?.link === `/vendor/orders/${e}/chat`);
  const top = (await loadNotifications(vendor.client)).list[0];
  check("it moved to the top of the vendor's list", top?.id === vChat[0]?.id, top);
  check("the sender gets no message notification", (await allFor(juan.id)).every((x) => x.kind !== "message"));
  const types = await waitFor(() => vendorLive.events.slice(vendorChatBefore).filter((x) => x.row.kind === "message").length >= 3);
  const chatEvents = vendorLive.events.slice(vendorChatBefore).filter((x) => x.row.kind === "message").map((x) => x.type);
  check("Realtime: an INSERT, then an UPDATE for each next message", types && chatEvents.join() === "INSERT,UPDATE,UPDATE", chatEvents);

  const firstId = vChat[0].id;
  const r1 = await vendor.client.rpc("mark_notifications_read", { p_ids: [firstId] });
  check("the vendor marks it read", r1.data === 1, r1.error ?? r1.data);
  await sleep(GAP);
  await send(juan, e, "Thank you!");
  vChat = (await mine(vendor)).filter((x) => x.kind === "message" && x.order_id === e);
  check("once read, the next message starts a new row", vChat.length === 2 && vChat[1].id !== firstId, vChat);
  check(
    '…"Juan D.: 1 new message"; the read one keeps its count',
    vChat[1]?.title === "Juan D.: 1 new message" && vChat[1]?.message_count === 1 && vChat[1]?.body === "Thank you!" && vChat[0]?.message_count === 3 && !!vChat[0]?.read_at,
    vChat,
  );
  const unreadChatRows = (await allFor(vendor.id)).filter((x) => x.kind === "message" && x.order_id === e && !x.read_at);
  check("never more than one unread chat row per user and order", unreadChatRows.length === 1);
  await send(vendor, e, "Noted po!");
  const jChat = (await allFor(juan.id)).filter((x) => x.kind === "message");
  check(
    'the vendor\'s reply -> the customer: "Notif Kitchen: 1 new message", link to the chat',
    jChat.length === 1 && jChat[0].title === "Notif Kitchen: 1 new message" && jChat[0].link === `/orders/${e}/chat` && jChat[0].body === "Noted po!",
    jChat,
  );
  const f = await placeOrder(juan, store, 1);
  await send(juan, f, "Another order");
  const perOrder = (await allFor(vendor.id)).filter((x) => x.kind === "message" && !x.read_at);
  check("another order gets its own chat row", perOrder.length === 2 && new Set(perOrder.map((x) => x.order_id)).size === 2, perOrder);

  console.log("\nReviews");
  must(await juan.client.rpc("submit_review", { p_order_id: a, p_rating: 4, p_comment: "Masarap!" }), "submit_review");
  const vRev = (await allFor(vendor.id)).filter((x) => x.kind === "review");
  check(
    'a review -> the vendor: "New 4-star review", link to Reviews',
    vRev.length === 1 && vRev[0].title === "New 4-star review" && vRev[0].body === `Juan D. · Order #${a}: "Masarap!"` && vRev[0].link === "/vendor/reviews",
    vRev,
  );
  check("the reviewer gets nothing for it", (await allFor(juan.id)).every((x) => x.kind !== "review"));
  const reviewId = must(await juan.client.from("reviews").select("id").eq("order_id", a).single(), "review id").id;
  must(await vendor.client.rpc("reply_to_review", { p_review_id: reviewId, p_reply: "Salamat po!" }), "reply");
  const jRep = (await allFor(juan.id)).filter((x) => x.kind === "review_reply");
  check(
    "the reply -> the customer, link to the order's review",
    jRep.length === 1 && jRep[0].title === "Notif Kitchen replied to your review" && jRep[0].body === "Salamat po!" && jRep[0].link === `/orders/${a}#rate`,
    jRep,
  );
  check("the vendor gets nothing for their own reply", (await allFor(vendor.id)).every((x) => x.kind !== "review_reply"));

  console.log("\nOnly your own");
  const vendorRows = await allFor(vendor.id);
  const vendorIds = vendorRows.map((x) => x.id);
  check("another customer reads none of them", ((await maria.client.from("notifications").select("id").in("id", vendorIds)).data ?? []).length === 0);
  check("another vendor reads none of them", ((await otherVendor.client.from("notifications").select("id")).data ?? []).length === 0);
  check("logged out reads none", ((await anon.from("notifications").select("id")).data ?? []).length === 0);
  check("the customer reads only their own", (await mine(juan)).length === (await allFor(juan.id)).length && (await mine(juan)).every((x) => !vendorIds.includes(x.id)));
  await sleep(2000);
  check("another customer got no Realtime event", mariaLive.events.length === 0, mariaLive.events);
  await Promise.all([vendorLive.stop(), mariaLive.stop()]);

  console.log("\nNo insert, no delete, only read_at");
  const ins = await juan.client.from("notifications").insert({ user_id: juan.id, kind: "order_status", title: "Fake", link: "/orders" });
  check("nobody inserts from the browser", code(ins) !== "ok", code(ins));
  const insOther = await juan.client.from("notifications").insert({ user_id: vendor.id, kind: "new_order", title: "Fake", link: "/vendor" });
  check("…not even for someone else", code(insOther) !== "ok");
  const target = (await allFor(juan.id))[0];
  const del = await juan.client.from("notifications").delete().eq("id", target.id).select("id");
  check("nobody deletes (the row is still there)", (await allFor(juan.id)).some((x) => x.id === target.id), del.error?.message ?? del.data);
  check("the title can't be changed (no grant)", code(await juan.client.from("notifications").update({ title: "Changed" }).eq("id", target.id)) !== "ok");
  check("the owner can't be changed (no grant)", code(await juan.client.from("notifications").update({ user_id: maria.id }).eq("id", target.id)) !== "ok");
  const stealMark = await juan.client.from("notifications").update({ read_at: new Date().toISOString() }).in("id", vendorIds).select("id");
  check("nobody marks someone else's read (0 rows)", !stealMark.error && (stealMark.data ?? []).length === 0, stealMark.error ?? stealMark.data);
  const stealRpc = await juan.client.rpc("mark_notifications_read", { p_ids: vendorIds });
  check("…nor through mark_notifications_read()", stealRpc.data === 0, stealRpc.error ?? stealRpc.data);
  check("…so the vendor's unread ones are still unread", (await allFor(vendor.id)).filter((x) => !x.read_at).length === vendorRows.filter((x) => !x.read_at).length);
  const fake = await juan.client.from("notifications").update({ read_at: "2000-01-01T00:00:00Z" }).eq("id", target.id).select("read_at").single();
  check("a made-up read time becomes the real time", !fake.error && Date.parse(fake.data?.read_at ?? "") > Date.now() - 5 * 60_000, fake.error ?? fake.data);
  const firstRead = fake.data?.read_at;
  await juan.client.from("notifications").update({ read_at: null }).eq("id", target.id);
  await juan.client.from("notifications").update({ read_at: new Date(Date.now() + 3600_000).toISOString() }).eq("id", target.id);
  const after = (await allFor(juan.id)).find((x) => x.id === target.id);
  check("read_at is set once: never cleared, never changed", after?.read_at === firstRead, { after: after?.read_at, firstRead });

  console.log("\nMark all and the app helpers");
  const before = await loadNotifications(juan.client);
  check("loadNotifications: newest first, with the unread count", before.unread === before.list.filter((x) => !x.read_at).length && before.list[0].id === Math.max(...before.list.map((x) => x.id)), before.unread);
  check("markNotificationsReadWith refuses bad ids before calling the database", !(await markNotificationsReadWith(juan.client, [])).ok && !(await markNotificationsReadWith(juan.client, [-1])).ok && !(await markNotificationsReadWith(juan.client, [1.5])).ok);
  const someId = before.list.find((x) => !x.read_at)!.id;
  check("markNotificationsReadWith marks one", (await markNotificationsReadWith(juan.client, [someId])).ok && !!(await allFor(juan.id)).find((x) => x.id === someId)?.read_at);
  check("markNotificationsReadWith(null) marks all", (await markNotificationsReadWith(juan.client, null)).ok && (await loadNotifications(juan.client)).unread === 0);
  check("…the vendor's are untouched", (await allFor(vendor.id)).some((x) => !x.read_at));
  const allRpc = await vendor.client.rpc("mark_notifications_read", { p_ids: null });
  check("mark_notifications_read() with no ids returns how many it marked", typeof allRpc.data === "number" && allRpc.data > 0 && (await loadNotifications(vendor.client)).unread === 0, allRpc.error ?? allRpc.data);
  const anonRpc = await anon.rpc("mark_notifications_read", { p_ids: null });
  check("logged out can't call it", anonRpc.error !== null);

  console.log("\nScripts with the secret key create none");
  const countBefore = (await allFor(vendor.id)).length + (await allFor(juan.id)).length;
  const scripted = must(
    await admin
      .from("orders")
      .insert({ customer_id: juan.id, vendor_id: store.id, fulfillment: "pickup", subtotal: 90, total: 90, status: "pending" })
      .select("id")
      .single(),
    "admin order",
  );
  must(await admin.from("order_items").insert({ order_id: scripted.id, name: "Test silog", price: 90, qty: 1 }), "admin item");
  must(await admin.from("order_status_history").insert({ order_id: scripted.id, status: "pending", changed_by: juan.id }), "admin history");
  must(await admin.from("order_status_history").insert({ order_id: scripted.id, status: "accepted", changed_by: vendor.id }), "admin history 2");
  must(await admin.from("messages").insert({ order_id: scripted.id, sender_id: juan.id, body: "seeded" }), "admin message");
  must(await admin.from("orders").update({ status: "completed", ended_at: new Date().toISOString() }).eq("id", scripted.id), "admin complete");
  must(await admin.from("reviews").insert({ order_id: scripted.id, customer_id: juan.id, vendor_id: store.id, rating: 5, vendor_reply: "Thanks", replied_at: new Date().toISOString() }), "admin review");
  const countAfter = (await allFor(vendor.id)).length + (await allFor(juan.id)).length;
  check("orders, history, messages and reviews from a script make no notifications", countAfter === countBefore, { countBefore, countAfter });
}

async function main() {
  unitTests();
  await databaseTests();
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
        const { count: stores } = await admin.from("vendors").select("id", { count: "exact", head: true }).in("id", testStoreIds);
        const { count: rows } = await admin.from("notifications").select("id", { count: "exact", head: true }).in("user_id", testUserIds);
        check("cleanup: the test stores, orders and notifications are gone", stores === 0 && rows === 0, { stores, rows });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
