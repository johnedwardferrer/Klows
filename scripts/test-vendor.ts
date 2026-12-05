// Vendor screens test. Run with: npm run test:vendor
//
// Part 1 (unit): the vendor order rules (src/lib/vendor-orders.ts) and the product, store,
//   hours and photo checks (src/lib/vendor-store.ts).
// Part 2 (database): does what the vendor screens do, as logged-in vendors and a customer
//   with the publishable key: live new-order events, Accept/Decline/next steps/Cancel,
//   hidden customer details, products, photo uploads, the open switch, capacity and hours.
//   Uses ONLY its own throwaway users and two throwaway stores (@klows-vendortest.test),
//   never the seeded demo stores. Everything it creates (users, stores, orders, photos) is
//   deleted at the end, even when a check fails or the run stops early.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { STATUS_TEXT, loadMyOrder, type OrderStatus } from "../src/lib/orders.ts";
import { ACTION_TIMEOUT_MS, SAVE_TIMEOUT_MESSAGE, SUPABASE_TIMEOUT_MS, TimeoutError, fetchWithTimeout, isTimeoutError, withTimeout } from "../src/lib/timeout.ts";
import { createServer } from "node:http";
import {
  REASONS,
  canCancel,
  canDecline,
  completedToday,
  dashboardCounts,
  dayKey,
  groupOf,
  historyLabel,
  loadMyStore,
  loadVendorOrder,
  loadVendorOrders,
  newPendingIds,
  nextAction,
  ordersIn,
  parseGroup,
  salesToday,
  statusUpdateMessage,
  type VendorOrder,
} from "../src/lib/vendor-orders.ts";
import {
  MAX_PHOTO_BYTES,
  PHOTO_BUCKET,
  capacityProblem,
  checkProduct,
  checkStore,
  hoursMessage,
  hoursProblems,
  isOvernight,
  joinOvernight,
  ownPhotoPath,
  splitOvernight,
  parseMoney,
  photoFileProblem,
  photoUrlFor,
} from "../src/lib/vendor-store.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-vendortest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-vendortest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const TZ = "Asia/Manila"; // Part 1 (unit tests with fixed times)

// Requests that never got an answer (connection reset, DNS, timeout). supabase-js doesn't
// throw on these: it returns { error: { message: "TypeError: fetch failed" } }, so a step
// that ignores its result fails later in a confusing way. Each one is logged here (time,
// request, low-level cause) and listed at the end.
const netFailures: string[] = [];
const loggedFetch: typeof fetch = async (input, init) => {
  try {
    return await fetch(input, init);
  } catch (err) {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    netFailures.push(
      `${new Date().toISOString()} ${init?.method ?? "GET"} ${new URL(href).pathname}: ${(err as Error).message}` +
        (cause ? ` (${cause.code ?? cause.message})` : ""),
    );
    throw err;
  }
};
const noSession = { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: loggedFetch } };
const admin = createClient(url, secretKey, noSession);

// Part 2's stores: a time zone where it is between 9 AM and 3 PM right now, so "today"
// (orders today, completed today) can't change in the middle of a run. With a fixed
// Asia/Manila, a run that crossed midnight there (16:00 UTC) failed those checks.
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
function midDayZone(now: Date): string {
  const zone = ZONES.find((z) => localHour(now, z) >= 9 && localHour(now, z) < 15);
  if (!zone) throw new Error("No test time zone is at mid-day right now");
  return zone;
}
const STORE_TZ = midDayZone(new Date());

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

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function fakeOrder(id: number, status: OrderStatus, extra: Partial<VendorOrder> = {}): VendorOrder {
  return {
    id,
    vendor_id: "v",
    status,
    fulfillment: "pickup",
    subtotal: 100,
    delivery_fee: 0,
    total: 100,
    payment_method: "cash",
    note: null,
    created_at: "2026-11-30T01:00:00Z",
    updated_at: "2026-11-30T01:00:00Z",
    ended_at: null,
    requested_at: null,
    customer_name: "Ana",
    customer_phone: null,
    delivery_address: null,
    items: [],
    ...extra,
  };
}

function unitTests() {
  console.log("\nOrder buttons");
  const steps = (fulfillment: "pickup" | "delivery") => {
    const path: string[] = [];
    let s: OrderStatus = "pending";
    for (let n = nextAction({ status: s, fulfillment }); n; n = nextAction({ status: s, fulfillment })) {
      path.push(n.label);
      s = n.status;
    }
    return path.join(" > ") + ` => ${s}`;
  };
  check(
    "pickup: Accept > Start preparing > Ready for pickup > Mark as completed",
    steps("pickup") === "Accept order > Start preparing > Ready for pickup > Mark as completed => completed",
    steps("pickup"),
  );
  check(
    "delivery: … > Out for delivery > Mark as completed",
    steps("delivery") === "Accept order > Start preparing > Out for delivery > Mark as completed => completed",
    steps("delivery"),
  );
  check("no button after completed, declined or cancelled", (["completed", "declined", "cancelled"] as OrderStatus[]).every((s) => nextAction({ status: s, fulfillment: "pickup" }) === null));
  check("Decline only while new", canDecline("pending") && !canDecline("accepted"));
  check("Cancel only when accepted or preparing", canCancel("accepted") && canCancel("preparing") && !canCancel("pending") && !canCancel("ready_for_pickup"));
  check("the 4 reasons match update_order_status()", REASONS.join("|") === "No capacity left|Closed|Too far|Not enough time");

  console.log("\nDashboard groups and counts");
  check("groups: pending=new, preparing=active, completed=done, cancelled=closed", groupOf("pending") === "new" && groupOf("preparing") === "active" && groupOf("out_for_delivery") === "active" && groupOf("completed") === "done" && groupOf("cancelled") === "closed" && groupOf("declined") === "closed");
  check("unknown filter falls back to New", parseGroup("x") === "new" && parseGroup(undefined) === "new" && parseGroup("closed") === "closed");
  const list = [
    fakeOrder(3, "pending", { created_at: "2026-11-30T03:00:00Z" }),
    fakeOrder(2, "pending", { created_at: "2026-11-30T02:00:00Z" }),
    fakeOrder(1, "accepted"),
  ];
  check("new orders show oldest first (waiting longest on top)", ordersIn(list, "new").map((o) => o.id).join() === "2,3");
  check("Manila day: 30 Nov 17:00 UTC is already 1 Dec", dayKey("2026-11-30T17:00:00Z", TZ) === "2026-12-01");
  const now = new Date("2026-11-30T10:00:00Z"); // 6 PM in Manila
  const done = [
    fakeOrder(10, "completed", { updated_at: "2026-11-30T09:00:00Z", total: 0.1 }),
    fakeOrder(11, "completed", { updated_at: "2026-11-30T09:30:00Z", total: 0.2 }),
    fakeOrder(12, "completed", { updated_at: "2026-11-29T15:00:00Z", total: 500 }), // 11 PM yesterday in Manila
    fakeOrder(13, "cancelled", { updated_at: "2026-11-30T09:00:00Z", total: 70 }),
  ];
  check("completed today counts only today's completed orders (store time zone)", completedToday(done, TZ, now).map((o) => o.id).join() === "10,11");
  check("sales today adds in centavos (₱0.10 + ₱0.20 = ₱0.30)", salesToday(done, TZ, now) === 0.3, salesToday(done, TZ, now));
  const counts = dashboardCounts([...list, ...done], TZ, now);
  check("dashboard counts: 2 new, 1 active, 2 completed today", counts.new === 2 && counts.active === 1 && counts.completedToday === 2);
  check("a new order is noticed once (toast)", newPendingIds(list, new Set([2])).join() === "3" && newPendingIds(list, new Set([2, 3])).length === 0);
  check("history: 'by you' vs 'by the customer'", historyLabel({ status: "accepted", changed_by: "me" }, "me") === "Accepted by you" && historyLabel({ status: "cancelled", changed_by: "c" }, "me") === "Cancelled by the customer");
  const msgs = ["INVALID_TRANSITION", "REASON_REQUIRED", "INVALID_REASON", "ORDER_NOT_FOUND", undefined].map(statusUpdateMessage);
  check("every update_order_status() error has its own message", new Set(msgs).size === msgs.length);

  console.log("\nProduct form");
  const good = checkProduct({ name: "  Adobo  ", description: "", price: "₱1,250.50", category: "rice", emoji: "🍛", is_available: true, popular: false });
  check("a valid product passes (trimmed, price parsed)", good.ok && good.value.name === "Adobo" && good.value.price === 1250.5 && good.value.description === null);
  const bad = checkProduct({ name: "", price: "abc", category: "pizza", emoji: "" });
  check("missing name, bad price, unknown category and no picture are caught", !bad.ok && !!bad.errors.name && !!bad.errors.price && !!bad.errors.category && !!bad.errors.emoji);
  check("price must be more than 0 with at most 2 decimals", parseMoney("0.005") === null && !checkProduct({ name: "x", price: "0", category: "rice", emoji: "🍛" }).ok);

  console.log("\nProduct photos");
  check("JPG, PNG and WebP up to 5 MB are fine", photoFileProblem({ type: "image/webp", size: MAX_PHOTO_BYTES }) === null);
  check("other file types are refused", !!photoFileProblem({ type: "image/gif", size: 10 }));
  check("files over 5 MB are refused", !!photoFileProblem({ type: "image/jpeg", size: MAX_PHOTO_BYTES + 1 }));
  const base = "https://x.supabase.co";
  check("a photo in the vendor's own folder is accepted", ownPhotoPath(photoUrlFor("u1/a.jpg", base), base, "u1") === "u1/a.jpg");
  check("a photo in another vendor's folder is refused", ownPhotoPath(photoUrlFor("u2/a.jpg", base), base, "u1") === null);
  check("odd paths are refused (../, sub-folders, other sites)", ownPhotoPath(photoUrlFor("u1/../u2/a.jpg", base), base, "u1") === null && ownPhotoPath(photoUrlFor("u1/x/a.jpg", base), base, "u1") === null && ownPhotoPath("https://evil.test/storage/v1/object/public/product-photos/u1/a.jpg", base, "u1") === null);

  console.log("\nStore form, capacity and hours");
  const store = { name: "Shop", offers_pickup: true, offers_delivery: false, pickup_address: "", delivery_fee: "0", min_order: "0", prep_minutes: "30" };
  check("pickup needs a pickup address", !checkStore(store).ok);
  check("pickup or delivery must be on", (() => { const r = checkStore({ ...store, offers_pickup: false }); return !r.ok && !!r.errors.offers_delivery; })());
  check("a valid store passes", checkStore({ ...store, pickup_address: "12 Street" }).ok);
  check("prep time must be 0–1440 whole minutes", !checkStore({ ...store, pickup_address: "a", prep_minutes: "1.5" }).ok);
  check("orders per day must be 1–999", capacityProblem(0) !== null && capacityProblem(1000) !== null && capacityProblem("12") === null);
  const h = (d: number, o: string, c: string) => ({ day_of_week: d, opens: o, closes: c });
  check("two ranges on a day are fine, even touching (8–12, 12–5)", Object.keys(hoursProblems([h(1, "08:00", "12:00"), h(1, "12:00", "17:00")])).length === 0);
  check("closing before opening is caught", hoursProblems([h(2, "17:00", "08:00")])[2] === "INVALID_HOURS");
  check("overlapping ranges are caught", hoursProblems([h(3, "08:00", "12:00"), h(3, "11:00", "14:00")])[3] === "OVERLAPPING_HOURS");
  check("more than 4 ranges a day is caught", hoursProblems([0, 1, 2, 3, 4].map((i) => h(4, `0${i}:00`, `0${i}:30`)))[4] === "TOO_MANY_RANGES");
  check("an empty time is caught", hoursProblems([h(5, "", "10:00")])[5] === "INVALID_HOURS");
  check("hours messages are plain", hoursMessage("OVERLAPPING_HOURS").includes("overlap"));
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  check("5 PM – 6 AM Monday is saved as Mon 17:00–23:59 + Tue 00:00–06:00", same(splitOvernight([h(1, "17:00", "06:00")]), [h(1, "17:00", "23:59"), h(2, "00:00", "06:00")]));
  check("Saturday night runs into Sunday morning", same(splitOvernight([h(6, "18:00", "02:00")]), [h(6, "18:00", "23:59"), h(0, "00:00", "02:00")]));
  check("closing at 00:00 means until midnight (one range)", same(splitOvernight([h(3, "17:00", "00:00")]), [h(3, "17:00", "23:59")]));
  check("same-day and empty ranges are left alone", same(splitOvernight([h(1, "08:00", "12:00"), h(2, "", "10:00")]), [h(1, "08:00", "12:00"), h(2, "", "10:00")]));
  check("split overnight hours pass the hours check", Object.keys(hoursProblems(splitOvernight([h(1, "17:00", "06:00"), h(2, "17:00", "06:00")]))).length === 0);
  check("an overnight morning that overlaps the next day's hours is caught", hoursProblems(splitOvernight([h(1, "17:00", "06:00"), h(2, "05:00", "09:00")]))[2] === "OVERLAPPING_HOURS");
  check("stored pairs load back as one overnight row", same(joinOvernight([h(1, "17:00", "23:59"), h(2, "00:00", "06:00")]), [h(1, "17:00", "06:00")]));
  const night = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => [h(d, "18:00", "23:59"), h(d, "00:00", "05:00")]);
  check("a seeded-style night week joins into 7 rows and splits back to the same hours", (() => {
    const rows = joinOvernight(night);
    const back = splitOvernight(rows);
    const key = (l: { day_of_week: number; opens: string; closes: string }[]) => l.map((r) => `${r.day_of_week} ${r.opens} ${r.closes}`).sort().join("|");
    return rows.length === 7 && key(back) === key(night);
  })());
  check("all-day ranges on two days are not joined", same(joinOvernight([h(1, "00:00", "23:59"), h(2, "00:00", "23:59")]), [h(1, "00:00", "23:59"), h(2, "00:00", "23:59")]));
  check("a midnight–morning range alone stays as it is", same(joinOvernight([h(2, "00:00", "06:00")]), [h(2, "00:00", "06:00")]));
  check("isOvernight ignores empty times", !isOvernight(h(1, "17:00", "")) && isOvernight(h(1, "17:00", "06:00")));
}

// ---------------------------------------------------------------------------
// Part 2: against the linked project (throwaway stores and users only)
// ---------------------------------------------------------------------------

type TestUser = { id: string; client: SupabaseClient };
const testUserIds: string[] = [];
const testStoreIds: string[] = [];

async function listTestUsers(): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) if (user.email?.endsWith(DOMAIN)) ids.push(user.id);
    if (data.users.length < 1000) break;
  }
  return ids;
}

async function photoFiles(userId: string): Promise<string[]> {
  const { data, error } = await admin.storage.from(PHOTO_BUCKET).list(userId, { limit: 1000 });
  if (error) throw error;
  return (data ?? []).map((f) => `${userId}/${f.name}`);
}

async function deleteTestData() {
  const ids = [...new Set([...(await listTestUsers()), ...testUserIds])];
  for (const id of ids) {
    const files = await photoFiles(id);
    if (files.length) {
      const { error } = await admin.storage.from(PHOTO_BUCKET).remove(files);
      if (error) throw error;
    }
    // FK cascades remove the profile, store, hours, products, orders and history.
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && !/not found/i.test(error.message)) throw error;
  }
}

async function makeUser(name: string, role: "customer" | "vendor"): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Test ${name}`, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  testUserIds.push(created.data.user.id);
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  await client.realtime.setAuth(signIn.data.session.access_token);
  return { id: created.data.user.id, client };
}

async function makeStore(owner: TestUser, name: string) {
  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: owner.id,
        name,
        country_code: "PH",
        timezone: STORE_TZ,
        location: "SRID=4326;POINT(0 0)", // far from every demo store
        pickup_address: "12 Test Street",
        contact_phone: "0900 333 4444",
        offers_pickup: true,
        offers_delivery: true,
        delivery_fee: 25,
        min_order: 0,
        is_open: true,
        daily_capacity: 20,
      })
      .select("id, name")
      .single(),
    `insert store ${name}`,
  );
  testStoreIds.push(store.id);
  await allDayHours(store.id);
  return store;
}

async function allDayHours(storeId: string) {
  must(await admin.from("operating_hours").delete().eq("vendor_id", storeId), "clear hours");
  must(
    await admin
      .from("operating_hours")
      .insert([0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: storeId, day_of_week: d, opens: "00:00", closes: "23:59:59" }))),
    "insert hours",
  );
}

async function count(table: string, column: string, notIn: string[]): Promise<number> {
  const { count: n, error } = await admin
    .from(table)
    .select("id", { count: "exact", head: true })
    .not(column, "in", `(${notIn.join(",")})`);
  if (error) throw new Error(`count ${table}: ${error.message}`);
  return n ?? 0;
}

// Subscribe the way useLiveOrders() does and wait for the "system ok" message.
async function listen(client: SupabaseClient, filter?: string) {
  const events: { at: number; payload: { eventType: string; new: Record<string, unknown> } }[] = [];
  let ready!: () => void;
  const statuses: string[] = [];
  const isReady = new Promise<void>((resolve, reject) => {
    ready = resolve;
    setTimeout(() => reject(new Error(`Realtime did not connect in 15 s (channel: ${statuses.join(" > ") || "no status"})`)), 15000);
  });
  const channel = client
    .channel(`test:${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "orders", ...(filter ? { filter } : {}) }, (p) => {
      events.push({ at: Date.now(), payload: p as never });
    })
    .on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === "postgres_changes" && payload.status === "ok") ready();
    })
    .subscribe((status, err) => {
      statuses.push(err ? `${status}: ${err.message}` : status);
    });
  await isReady;
  return { events, stop: () => client.removeChannel(channel) };
}

// Reads until `ok` holds (or 10 s pass) and returns the last value read, so a check waits
// for the new state instead of assuming it. A read that fails is tried again.
async function settle<T>(read: () => Promise<T>, ok: (value: T) => boolean, ms = 10_000): Promise<T | undefined> {
  const end = Date.now() + ms;
  let last: T | undefined;
  while (true) {
    try {
      last = await read();
      if (ok(last)) return last;
    } catch {
      // network hiccup: read again
    }
    if (Date.now() >= end) return last;
    await sleep(250);
  }
}

async function waitFor(fn: () => boolean, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(100);
  }
  return fn();
}

async function databaseTests() {
  await deleteTestData(); // leftovers from a run that was killed
  const seeded = await admin.from("vendors").select("id");
  const seededIds = (seeded.data ?? []).map((v) => v.id as string);
  const before = {
    orders: await count("orders", "vendor_id", ["00000000-0000-0000-0000-000000000000"]),
    products: await count("products", "vendor_id", ["00000000-0000-0000-0000-000000000000"]),
    hours: await count("operating_hours", "vendor_id", ["00000000-0000-0000-0000-000000000000"]),
  };

  const vendorA = await makeUser("vendor-a", "vendor");
  const vendorB = await makeUser("vendor-b", "vendor");
  const customer = await makeUser("customer", "customer");
  const storeA = await makeStore(vendorA, "Vendor Test Kitchen A");
  const storeB = await makeStore(vendorB, "Vendor Test Kitchen B");
  const [rice, tea] = must(
    await admin
      .from("products")
      .insert([
        { vendor_id: storeA.id, name: "Test adobo rice", price: 120, category: "rice", emoji: "🍛" },
        { vendor_id: storeA.id, name: "Test iced tea", price: 35, category: "drinks", emoji: "🥤" },
      ])
      .select("id, name")
      .order("name"),
    "insert products",
  );
  must(await admin.from("products").insert({ vendor_id: storeB.id, name: "B pancit", price: 90, category: "noodles", emoji: "🍜" }), "insert B product");

  const order = async (fulfillment: "pickup" | "delivery") => {
    const res = await customer.client.rpc("place_order", {
      p_vendor_id: storeA.id,
      p_fulfillment: fulfillment,
      p_items: [{ product_id: rice.id, qty: 2 }],
      p_delivery_address: fulfillment === "delivery" ? "7 Customer Road" : null,
      // Step 16: a real spot (a pin) inside the store's 3 km delivery area.
      ...(fulfillment === "delivery" ? { p_delivery_lat: 0.001, p_delivery_lng: 0.001, p_delivery_source: "pin" } : {}),
    });
    if (res.error) throw new Error(`place_order: ${res.error.message}`);
    return Number(res.data);
  };
  const setStatus = (who: TestUser, id: number, status: OrderStatus, reason?: string) =>
    who.client.rpc("update_order_status", { p_order_id: id, p_new_status: status, p_reason: reason ?? null });

  console.log("\nThe vendor's store");
  const myA = await loadMyStore(vendorA.client);
  check("get_my_vendor() returns the vendor's own store", myA?.id === storeA.id && myA?.timezone === STORE_TZ);
  check("… with orders today, capacity and open now", myA?.orders_today === 0 && myA?.daily_capacity === 20 && myA?.open_now === true);
  check("a customer has no store", (await loadMyStore(customer.client)) === null);

  console.log("\nNew order arrives live (phone A orders, phone B sees it)");
  const vendorLive = await listen(vendorA.client);
  check("the vendor's Realtime subscription is confirmed", true);
  const t0 = Date.now();
  const o1 = await order("delivery");
  const gotNew = await waitFor(() => vendorLive.events.some((e) => e.payload.new?.id === o1));
  const ms = (vendorLive.events.find((e) => e.payload.new?.id === o1)?.at ?? Date.now()) - t0;
  check(`the vendor gets the new order within 10 s (${ms} ms)`, gotNew && ms < 10_000);
  check("the event carries no delivery address (hidden column)", !vendorLive.events.some((e) => "delivery_address" in (e.payload.new ?? {})));
  const listA = await loadVendorOrders(vendorA.client);
  const new1 = listA.find((o) => o.id === o1);
  check("vendor_orders() lists it as New", !!new1 && groupOf(new1.status) === "new" && new1.customer_name === "Test customer");
  check("before accepting: customer phone and delivery address are hidden", new1?.customer_phone === null && new1?.delivery_address === null);
  check("the badge count (new orders) is 1", ordersIn(listA, "new").length === 1);
  const vendorBLive = await listen(vendorB.client);
  const otherOrder = await order("pickup");
  await sleep(1500);
  check("another vendor gets no event for this store's orders", !vendorBLive.events.some((e) => e.payload.new?.id === otherOrder));
  await vendorBLive.stop();

  console.log("\nAccept (phone B taps Accept, phone A shows Accepted)");
  const customerLive = await listen(customer.client, `id=eq.${o1}`);
  const t1 = Date.now();
  const accept = await setStatus(vendorA, o1, "accepted");
  check("Accept order works", !accept.error, accept.error?.message);
  const gotAccept = await waitFor(() => customerLive.events.some((e) => e.payload.new?.status === "accepted"));
  check(`the customer gets the change live (${Date.now() - t1} ms)`, gotAccept);
  const seen = await loadMyOrder(customer.client, o1);
  check(`the customer's order now says "${STATUS_TEXT.accepted}"`, seen?.status === "accepted" && STATUS_TEXT[seen.status] === "Accepted");
  await customerLive.stop();
  const acc = await loadVendorOrder(vendorA.client, o1);
  check("after accepting: the vendor sees the customer's phone and address", acc?.customer_phone === "0900 111 2222" && acc?.delivery_address === "7 Customer Road");
  check("another vendor can't open this order", (await loadVendorOrder(vendorB.client, o1)) === null);
  check("another vendor can't change it (ORDER_NOT_FOUND)", (await setStatus(vendorB, o1, "preparing")).error?.message === "ORDER_NOT_FOUND");

  console.log("\nNext steps follow the buttons");
  check("skipping a step is refused (accepted → ready)", (await setStatus(vendorA, o1, "out_for_delivery")).error?.message === "INVALID_TRANSITION");
  let walk = acc!;
  // At most 4 steps, stopping at the first failure, so a broken step can't loop forever.
  for (let i = 0, next = nextAction(walk); next && i < 4; i++, next = nextAction(walk)) {
    const r = await setStatus(vendorA, o1, next.status);
    check(`"${next.label}" works`, !r.error, r.error?.message);
    const fresh = await loadVendorOrder(vendorA.client, o1);
    if (r.error || !fresh) break;
    walk = fresh;
  }
  check("the delivery order ends completed", walk.status === "completed");
  check("history has every step, all by the right person", walk.history.map((x) => historyLabel(x, vendorA.id)).join(" | ") === "Order placed by the customer | Accepted by you | Preparing by you | Out for delivery by you | Completed by you", walk.history.map((x) => historyLabel(x, vendorA.id)));
  const afterDone = await loadVendorOrders(vendorA.client);
  check("it counts as completed today, with its sales", completedToday(afterDone, STORE_TZ).some((o) => o.id === o1) && salesToday(afterDone, STORE_TZ) === walk.total);

  console.log("\nPickup order: next steps");
  const pickupWalk = otherOrder;
  for (let i = 0, o = (await loadVendorOrder(vendorA.client, pickupWalk))!, next = nextAction(o); next && i < 4; i++) {
    const r = await setStatus(vendorA, pickupWalk, next.status);
    if (r.error) {
      check(`pickup "${next.label}" works`, false, r.error.message);
      break;
    }
    const fresh = await loadVendorOrder(vendorA.client, pickupWalk);
    if (!fresh) break;
    o = fresh;
    next = nextAction(o);
  }
  const pk = await loadVendorOrder(vendorA.client, pickupWalk);
  check("pickup goes Accept > Start preparing > Ready for pickup > Mark as completed", pk?.status === "completed" && pk.history.some((x) => x.status === "ready_for_pickup"));

  console.log("\nDecline and cancel need a reason");
  const o2 = await order("delivery");
  check("decline without a reason is refused (REASON_REQUIRED)", (await setStatus(vendorA, o2, "declined")).error?.message === "REASON_REQUIRED");
  check("a reason not in the list is refused (INVALID_REASON)", (await setStatus(vendorA, o2, "declined", "Busy")).error?.message === "INVALID_REASON");
  check("Decline with 'Too far' works", !(await setStatus(vendorA, o2, "declined", "Too far")).error);
  const d2 = await loadVendorOrder(vendorA.client, o2);
  check("the reason is saved in the history", d2?.history.at(-1)?.reason === "Too far" && d2.status === "declined");
  check("a declined order never shows the customer's phone or address", d2?.customer_phone === null && d2?.delivery_address === null);
  const o3 = await order("pickup");
  check("cancel while new is not allowed for the vendor (decline instead)", (await setStatus(vendorA, o3, "cancelled", "Closed")).error?.message === "INVALID_TRANSITION");
  const accept3 = await setStatus(vendorA, o3, "accepted");
  check("the vendor accepts the next order", !accept3.error, accept3.error?.message);
  check("Cancel an accepted order with 'Not enough time' works", !(await setStatus(vendorA, o3, "cancelled", "Not enough time")).error);
  const c3 = await loadMyOrder(customer.client, o3);
  check("the customer sees it cancelled by the vendor, with the reason", c3?.status === "cancelled" && c3.history.at(-1)?.reason === "Not enough time" && c3.history.at(-1)?.changed_by === vendorA.id);
  const o4 = await order("pickup");
  const cancel4 = await setStatus(customer, o4, "cancelled");
  check("the customer cancels their new order", !cancel4.error, cancel4.error?.message);
  const c4 = await settle(() => loadVendorOrder(vendorA.client, o4), (o) => o?.status === "cancelled");
  check(
    "a customer's cancel shows as 'Cancelled by the customer'",
    c4?.status === "cancelled" && historyLabel(c4.history.at(-1)!, vendorA.id) === "Cancelled by the customer",
    c4 ? { status: c4.status, last: c4.history.at(-1) } : c4,
  );
  const myAfter = await settle(() => loadMyStore(vendorA.client), (st) => st?.orders_today === 2);
  check("declined and cancelled orders don't count toward today's limit (2 of 5 count)", myAfter?.orders_today === 2, myAfter?.orders_today);

  console.log("\nProducts");
  const added = await vendorA.client
    .from("products")
    .insert({ vendor_id: storeA.id, name: "Test turon", price: 25, category: "merienda", emoji: "🍌" })
    .select("id")
    .single();
  check("the vendor adds a product to their store", !added.error, added.error?.message);
  const turonId = added.data?.id as string;
  const edited = await vendorA.client.from("products").update({ price: 30, name: "Test turon (2 pcs)" }).eq("id", turonId).select("price, name");
  check("the vendor edits it", Number(edited.data?.[0]?.price) === 30 && edited.data?.[0]?.name === "Test turon (2 pcs)");
  const intoA = await vendorB.client.from("products").insert({ vendor_id: storeA.id, name: "Sneaky", price: 1, category: "rice", emoji: "🍛" });
  check("another vendor can't add products to this store", !!intoA.error);
  const editA = await vendorB.client.from("products").update({ price: 1 }).eq("id", turonId).select("id");
  check("another vendor can't edit this store's products", !editA.error && editA.data?.length === 0);
  const delA = await vendorB.client.from("products").delete().eq("id", turonId).select("id");
  check("another vendor can't remove this store's products", !delA.error && delA.data?.length === 0);
  const custEdit = await customer.client.from("products").update({ price: 1 }).eq("id", turonId).select("id");
  check("a customer can't edit products", !custEdit.error && custEdit.data?.length === 0);
  const off = await vendorA.client.from("products").update({ is_available: false }).eq("id", tea.id).select("is_available");
  check("the Available switch turns a product off", off.data?.[0]?.is_available === false);
  const blocked = await customer.client.rpc("place_order", { p_vendor_id: storeA.id, p_fulfillment: "pickup", p_items: [{ product_id: tea.id, qty: 1 }] });
  check("… and customers can't order it (PRODUCT_UNAVAILABLE)", blocked.error?.message === "PRODUCT_UNAVAILABLE", blocked.error?.message);
  const backOn = await vendorA.client.from("products").update({ is_available: true }).eq("id", tea.id).select("id");
  check("the Available switch turns it back on", !backOn.error && backOn.data?.length === 1, backOn.error?.message);
  const removed = await vendorA.client.from("products").delete().eq("id", turonId).select("id");
  check("the vendor removes a product", removed.data?.length === 1);
  const oldOrderItems = await admin.from("order_items").select("name").eq("order_id", o1);
  check("past orders keep their items", oldOrderItems.data?.[0]?.name === "Test adobo rice");

  console.log("\nProduct photos (bucket product-photos)");
  // A real 1×1 PNG.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const own = `${vendorA.id}/${crypto.randomUUID()}.png`;
  const up = await vendorA.client.storage.from(PHOTO_BUCKET).upload(own, png, { contentType: "image/png" });
  check("the vendor uploads a photo to their own folder", !up.error, up.error?.message);
  const publicUrl = vendorA.client.storage.from(PHOTO_BUCKET).getPublicUrl(own).data.publicUrl;
  check("the photo URL passes the app's own-folder check", ownPhotoPath(publicUrl, url!, vendorA.id) === own);
  const fetched = await fetch(publicUrl, { signal: AbortSignal.timeout(15_000) });
  check("anyone can view the photo (public bucket)", fetched.ok && fetched.headers.get("content-type") === "image/png", fetched.status);
  const saved = await vendorA.client.from("products").update({ photo_url: publicUrl }).eq("id", rice.id).select("photo_url");
  check("the product saves the photo URL", saved.data?.[0]?.photo_url === publicUrl);
  const intoB = await vendorA.client.storage.from(PHOTO_BUCKET).upload(`${vendorB.id}/x.png`, png, { contentType: "image/png" });
  check("uploading into another vendor's folder is refused", !!intoB.error);
  const custUp = await customer.client.storage.from(PHOTO_BUCKET).upload(`${customer.id}/x.png`, png, { contentType: "image/png" });
  check("a customer can't upload photos", !!custUp.error);
  const txt = await vendorA.client.storage.from(PHOTO_BUCKET).upload(`${vendorA.id}/x.txt`, Buffer.from("hello"), { contentType: "text/plain" });
  check("a non-image file is refused", !!txt.error);
  const big = await vendorA.client.storage.from(PHOTO_BUCKET).upload(`${vendorA.id}/big.jpg`, Buffer.alloc(MAX_PHOTO_BYTES + 1024), { contentType: "image/jpeg" });
  check("a file over 5 MB is refused", !!big.error);
  const rmB = await vendorB.client.storage.from(PHOTO_BUCKET).remove([own]);
  check("another vendor can't delete the photo", (rmB.data ?? []).length === 0 && (await photoFiles(vendorA.id)).includes(own));
  const rm = await vendorA.client.storage.from(PHOTO_BUCKET).remove([own]);
  check("the vendor removes their photo", !rm.error && !(await photoFiles(vendorA.id)).includes(own));

  console.log("\nOpen switch and orders per day");
  const closeA = await vendorA.client.from("vendors").update({ is_open: false }).eq("owner_id", vendorA.id).select("id");
  check("the vendor switches the store off", closeA.data?.length === 1);
  const closedTry = await customer.client.rpc("place_order", { p_vendor_id: storeA.id, p_fulfillment: "pickup", p_items: [{ product_id: rice.id, qty: 1 }] });
  check("… and customers can't order (STORE_CLOSED)", closedTry.error?.message === "STORE_CLOSED");
  const reopen = await vendorA.client.from("vendors").update({ is_open: true }).eq("owner_id", vendorA.id).select("id");
  check("the vendor switches the store back on", !reopen.error && reopen.data?.length === 1, reopen.error?.message);
  const bOnA = await vendorB.client.from("vendors").update({ is_open: false }).eq("id", storeA.id).select("id");
  check("another vendor can't switch this store off", !bOnA.error && bOnA.data?.length === 0);
  const zero = await vendorA.client.from("vendors").update({ daily_capacity: 0 }).eq("owner_id", vendorA.id);
  check("orders per day can't be 0", !!zero.error);
  const capTwo = await vendorA.client.from("vendors").update({ daily_capacity: 2 }).eq("owner_id", vendorA.id).select("id");
  check("the vendor lowers orders per day to 2", !capTwo.error && capTwo.data?.length === 1, capTwo.error?.message);
  const full = await customer.client.rpc("place_order", { p_vendor_id: storeA.id, p_fulfillment: "pickup", p_items: [{ product_id: rice.id, qty: 1 }] });
  check("lowering the limit to today's count makes the store full (FULLY_BOOKED)", full.error?.message === "FULLY_BOOKED", full.error?.message);
  const twenty = await vendorA.client.from("vendors").update({ daily_capacity: 20 }).eq("owner_id", vendorA.id).select("id");
  check("the vendor raises it back to 20", !twenty.error && twenty.data?.length === 1, twenty.error?.message);
  const details = await vendorA.client
    .from("vendors")
    .update({ name: "Vendor Test Kitchen A2", tagline: "Fresh", offers_delivery: false, delivery_fee: 0, prep_minutes: 45 })
    .eq("owner_id", vendorA.id)
    .select("name, offers_delivery, prep_minutes");
  check("store details save", details.data?.[0]?.name === "Vendor Test Kitchen A2" && details.data[0].offers_delivery === false && details.data[0].prep_minutes === 45);
  const noWay = await vendorA.client.from("vendors").update({ offers_pickup: false }).eq("owner_id", vendorA.id);
  check("pickup and delivery can't both be off", !!noWay.error);
  const noDelivery = await customer.client.rpc("place_order", { p_vendor_id: storeA.id, p_fulfillment: "delivery", p_items: [{ product_id: rice.id, qty: 1 }], p_delivery_address: "x" });
  check("with delivery off, delivery orders are refused (DELIVERY_NOT_OFFERED)", noDelivery.error?.message === "DELIVERY_NOT_OFFERED");

  console.log("\nOpening hours (set_my_hours)");
  const hoursOf = async (storeId: string) =>
    (await admin.from("operating_hours").select("day_of_week, opens, closes").eq("vendor_id", storeId).order("day_of_week").order("opens")).data ?? [];
  const bHoursBefore = (await hoursOf(storeB.id)).length;
  const two = [
    { day_of_week: 1, opens: "08:00", closes: "12:00" },
    { day_of_week: 1, opens: "13:00", closes: "17:00" },
    { day_of_week: 6, opens: "09:00", closes: "15:30" },
  ];
  const setOk = await vendorA.client.rpc("set_my_hours", { p_hours: two });
  check("the vendor saves new hours", !setOk.error, setOk.error?.message);
  const nowHours = await hoursOf(storeA.id);
  check("old hours are replaced (3 ranges now)", nowHours.length === 3 && nowHours[0].opens === "08:00:00" && nowHours[2].day_of_week === 6, nowHours);
  const overlap = await vendorA.client.rpc("set_my_hours", { p_hours: [...two, { day_of_week: 1, opens: "11:00", closes: "14:00" }] });
  check("overlapping ranges are refused (OVERLAPPING_HOURS)", overlap.error?.message === "OVERLAPPING_HOURS");
  const backwards = await vendorA.client.rpc("set_my_hours", { p_hours: [{ day_of_week: 2, opens: "17:00", closes: "08:00" }] });
  check("closing before opening is refused (INVALID_HOURS)", backwards.error?.message === "INVALID_HOURS");
  const badDay = await vendorA.client.rpc("set_my_hours", { p_hours: [{ day_of_week: 7, opens: "08:00", closes: "09:00" }] });
  const badTime = await vendorA.client.rpc("set_my_hours", { p_hours: [{ day_of_week: 1, opens: "25:00", closes: "26:00" }] });
  const notList = await vendorA.client.rpc("set_my_hours", { p_hours: { day_of_week: 1 } });
  check("a bad day, bad time or bad shape is refused (INVALID_HOURS)", [badDay, badTime, notList].every((r) => r.error?.message === "INVALID_HOURS"), [badDay, badTime, notList].map((r) => r.error?.message));
  check("a refused save changes nothing", (await hoursOf(storeA.id)).length === 3);
  const custHours = await customer.client.rpc("set_my_hours", { p_hours: [] });
  check("a customer has no store hours to set (STORE_NOT_FOUND)", custHours.error?.message === "STORE_NOT_FOUND");
  check("one vendor's save never touches another store's hours", (await hoursOf(storeB.id)).length === bHoursBefore);
  const anon = createClient(url!, publishableKey!, noSession);
  const anonHours = await anon.rpc("set_my_hours", { p_hours: [] });
  check("logged-out users can't call set_my_hours", !!anonHours.error);
  const closedAllWeek = await vendorA.client.rpc("set_my_hours", { p_hours: [] });
  check("no ranges at all means closed every day", !closedAllWeek.error && (await hoursOf(storeA.id)).length === 0);
  const outside = await customer.client.rpc("place_order", { p_vendor_id: storeA.id, p_fulfillment: "pickup", p_items: [{ product_id: rice.id, qty: 1 }] });
  check("… and customers can't order (OUTSIDE_HOURS)", outside.error?.message === "OUTSIDE_HOURS");
  check("… and the dashboard shows the store as not open now", (await loadMyStore(vendorA.client))?.open_now === false);

  await vendorLive.stop();

  console.log("\nDemo stores untouched");
  const notTest = testStoreIds;
  const after = {
    orders: await count("orders", "vendor_id", notTest),
    products: await count("products", "vendor_id", notTest),
    hours: await count("operating_hours", "vendor_id", notTest),
  };
  check("no order, product or hours changed in any other store", after.orders === before.orders && after.products === before.products && after.hours === before.hours, { before, after });
  check("the seeded stores are all still there", (await admin.from("vendors").select("id", { count: "exact", head: true }).in("id", seededIds)).count === seededIds.length);
}

// A request that never gets an answer must not wait forever (fixes before Step 16: a stalled
// request to Supabase once held the vendor's Accept on "Saving…").
async function timeoutTests() {
  console.log("\nTime limits (src/lib/timeout.ts)");
  check("limits: Supabase requests 10 s, order buttons 15 s", SUPABASE_TIMEOUT_MS === 10_000 && ACTION_TIMEOUT_MS === 15_000);
  check("the message", SAVE_TIMEOUT_MESSAGE === "Couldn't save. Check your connection and try again.");
  check("withTimeout passes a quick answer through", (await withTimeout(Promise.resolve(7), 200)) === 7);
  let err: unknown = null;
  const t0 = Date.now();
  try {
    await withTimeout(new Promise(() => {}), 200);
  } catch (e) {
    err = e;
  }
  check("withTimeout gives up on a promise that never settles (TimeoutError, ~200 ms)", err instanceof TimeoutError && Date.now() - t0 < 1500, err);
  let failedOwn: unknown = null;
  try {
    await withTimeout(Promise.reject(new Error("own")), 200);
  } catch (e) {
    failedOwn = e;
  }
  check("withTimeout keeps the promise's own error", failedOwn instanceof Error && (failedOwn as Error).message === "own");

  // A local server that accepts the request and never answers, like the stalled request.
  const silent = createServer(() => {});
  await new Promise<void>((r) => silent.listen(0, "127.0.0.1", () => r()));
  const port = (silent.address() as { port: number }).port;
  const t1 = Date.now();
  let fetchErr: unknown = null;
  try {
    await fetchWithTimeout(300)(`http://127.0.0.1:${port}/`);
  } catch (e) {
    fetchErr = e;
  }
  const took = Date.now() - t1;
  check(`fetchWithTimeout aborts a request with no answer (${took} ms)`, fetchErr !== null && took < 2000, fetchErr);
  const quick = createServer((_, res) => res.end("ok"));
  await new Promise<void>((r) => quick.listen(0, "127.0.0.1", () => r()));
  const qport = (quick.address() as { port: number }).port;
  const res = await fetchWithTimeout(300)(`http://127.0.0.1:${qport}/`);
  check("fetchWithTimeout returns a normal answer", (await res.text()) === "ok");
  const viaSupabase = createClient(`http://127.0.0.1:${port}`, "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout(300) },
  });
  const t2 = Date.now();
  const rpc = await viaSupabase.rpc("update_order_status", { p_order_id: 1, p_new_status: "accepted" });
  const took2 = Date.now() - t2;
  check(
    `supabase-js with it: a stalled call comes back as { error } after the limit (${took2} ms), not a hang`,
    !!rpc.error && took2 >= 250 && took2 < 2000 && isTimeoutError(rpc.error.message),
    rpc.error,
  );
  check(
    "isTimeoutError: the time limit yes, an error code or other network failure no",
    !isTimeoutError("INVALID_TRANSITION") && !isTimeoutError("TypeError: fetch failed") && !isTimeoutError(undefined),
  );
  silent.closeAllConnections();
  silent.close();
  quick.close();
}

async function main() {
  unitTests();
  await timeoutTests();
  await databaseTests();
}

// If a request never answers, stop after 8 minutes and still clean up.
const WATCHDOG_MS = 8 * 60_000;
setTimeout(() => {
  failed++;
  console.error(`\nTest run stopped: not finished after ${WATCHDOG_MS / 60_000} minutes.`);
  void finish();
}, WATCHDOG_MS).unref();

let finishing = false;

main()
  .catch((error) => {
    failed++;
    console.error("\nTest run stopped:", error instanceof Error ? error.message : error);
  })
  .finally(finish);

// Delete everything the run created, check nothing is left, print the result and exit.
async function finish() {
  if (finishing) return;
  finishing = true;
  {
    try {
      await deleteTestData();
      const leftUsers = await listTestUsers();
      const { count: leftStores } = testStoreIds.length
        ? await admin.from("vendors").select("id", { count: "exact", head: true }).in("id", testStoreIds)
        : { count: 0 };
      let leftFiles = 0;
      for (const id of testUserIds) leftFiles += (await photoFiles(id)).length;
      check("cleanup: test users, stores, orders and photos are gone", leftUsers.length === 0 && leftStores === 0 && leftFiles === 0, { leftUsers, leftStores, leftFiles });
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    if (netFailures.length) {
      console.log(`\nRequests that got no answer (network, not the app): ${netFailures.length}`);
      for (const f of netFailures) console.log(`  ${f}`);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  }
}
