// "Can serve you" test (Step 10). Run with: npm run test:serve
//
// Part 1 (unit): the serve rules in src/lib/serve-time.ts (earliest ready time, hours at a
//   time, ASAP and a later time, too soon, outside hours, closed, full, delivery +15 min,
//   night stores across midnight, other time zones), the time picker slots, the texts,
//   the "Can serve my time" Browse filter and the new place_order() messages.
// Part 2 (database): place_order() with a requested time, the new error codes, the saved
//   requested_at, "Sold outside Klows" (change_outside_sales(), RLS, counts toward the daily
//   limit, full on the customer side) on a throwaway store whose time zone is chosen so its
//   local time is mid-day (so no hardcoded zone can pass by luck). Uses ONLY its own
//   throwaway users and store (@klows-servetest.test), placed in the ocean far from the demo
//   stores; everything is deleted at the end, even when a check fails or the run stops.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { DEFAULT_FILTERS, activeFilterCount, applyFilters, filtersToParams, parseFilters } from "../src/lib/browse-filters.ts";
import { PLACE_ORDER_CODES, placeOrderMessage, toPlaceOrderCode } from "../src/lib/orders.ts";
import {
  canServe,
  earliestReady,
  liveChoice,
  listFulfillment,
  localParts,
  openAt,
  reasonShort,
  reasonText,
  requestedText,
  serveAll,
  timeSlots,
  whenLabel,
  type Serve,
  type ServeVendor,
} from "../src/lib/serve-time.ts";
import { fetchNearby, hoursByVendor, type Hours, type NearbyVendor, type Product } from "../src/lib/vendors.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-servetest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-servetest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
// In the South Atlantic, far from every demo store.
const SPOT = { lat: -40, lng: -30 };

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

const MIN = 60_000;
const at = (iso: string) => new Date(iso);
const reason = (s: Serve) => (s.ok ? "ok" : s.reason);

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function unitTests() {
  const MNL = "Asia/Manila"; // UTC+8, no daylight saving
  // Tuesday 2026-12-01 in Manila. 02:00Z = 10:00 Manila.
  const tue = 2;
  const day: Hours[] = [{ day_of_week: tue, opens: "10:00:00", closes: "19:00:00" }];
  const v: ServeVendor = { is_open: true, open_now: true, full_today: false, prep_minutes: 30, timezone: MNL };

  console.log("\nEarliest ready time");
  check("10:02:10 + 30 min pickup = 10:35 (rounded up to 5 min)", earliestReady(30, "pickup", at("2026-12-01T02:02:10Z")).toISOString() === "2026-12-01T02:35:00.000Z");
  check("delivery adds 15 min: 10:50", earliestReady(30, "delivery", at("2026-12-01T02:02:10Z")).toISOString() === "2026-12-01T02:50:00.000Z");
  check("on an exact 5-minute mark it isn't pushed further", earliestReady(30, "pickup", at("2026-12-01T02:00:00Z")).toISOString() === "2026-12-01T02:30:00.000Z");

  console.log("\nLocal time in the store's time zone");
  const lp = localParts(at("2026-12-01T16:30:00Z"), MNL);
  check("16:30Z is 00:30 on Wednesday Dec 2 in Manila", lp.date === "2026-12-02" && lp.dow === 3 && lp.seconds === 1800, lp);
  const ny = localParts(at("2026-12-01T16:30:00Z"), "America/New_York");
  check("… and 11:30 on Tuesday Dec 1 in New York", ny.date === "2026-12-01" && ny.dow === 2 && ny.seconds === 11.5 * 3600, ny);
  check("closing time itself counts as open (ready at 7:00 PM, closes 7 PM)", openAt(day, MNL, at("2026-12-01T11:00:00Z")));
  check("7:05 PM is outside hours", !openAt(day, MNL, at("2026-12-01T11:05:00Z")));
  check("9:55 AM is outside hours", !openAt(day, MNL, at("2026-12-01T01:55:00Z")));
  check("another day's hours don't count", !openAt([{ ...day[0], day_of_week: 3 }], MNL, at("2026-12-01T05:00:00Z")));

  console.log("\nCan serve: ASAP and a later time");
  const now = at("2026-12-01T02:00:00Z"); // 10:00 AM
  const asap = canServe(v, day, null, "pickup", now);
  check("ASAP at 10:00 with 30 min prep: ready by 10:30", asap.ok && asap.readyAt.toISOString() === "2026-12-01T02:30:00.000Z", asap);
  check("closed store: closed", reason(canServe({ ...v, is_open: false }, day, null, "pickup", now)) === "closed");
  check("outside its hours right now: closed now", reason(canServe({ ...v, open_now: false }, day, at("2026-12-01T07:00:00Z"), "pickup", now)) === "closed_now");
  check("daily limit reached: full", reason(canServe({ ...v, full_today: true }, day, null, "pickup", now)) === "full");
  const three = canServe(v, day, at("2026-12-01T07:00:00Z"), "pickup", now);
  check("3:00 PM chosen: can serve, ready by 3:00 PM", three.ok && three.readyAt.toISOString() === "2026-12-01T07:00:00.000Z");
  check("10:15 AM chosen with 30 min prep: too soon", reason(canServe(v, day, at("2026-12-01T02:15:00Z"), "pickup", now)) === "too_soon");
  check("10:30 AM chosen (exactly the earliest): can serve", canServe(v, day, at("2026-12-01T02:30:00Z"), "pickup", now).ok);
  check("8:00 PM chosen (after closing): outside hours", reason(canServe(v, day, at("2026-12-01T12:00:00Z"), "pickup", now)) === "outside_hours");
  check("a time tomorrow: outside hours (only today)", reason(canServe(v, [...day, { ...day[0], day_of_week: 3 }], at("2026-12-02T03:00:00Z"), "pickup", now)) === "outside_hours");
  check("10:40 AM: pickup can serve…", canServe(v, day, at("2026-12-01T02:40:00Z"), "pickup", now).ok);
  check("… delivery can't (+15 min): too soon", reason(canServe(v, day, at("2026-12-01T02:40:00Z"), "delivery", now)) === "too_soon");
  const late = at("2026-12-01T10:45:00Z"); // 6:45 PM, ready 7:15 PM
  check("ASAP at 6:45 PM, closes 7 PM, 30 min prep: closes before it'd be ready", reason(canServe(v, day, null, "pickup", late)) === "outside_hours");
  check("closed and full: closed is the reason shown", reason(canServe({ ...v, is_open: false, full_today: true }, day, null, "pickup", now)) === "closed");

  console.log("\nNight stores and other time zones");
  const night: Hours[] = [
    { day_of_week: tue, opens: "18:00:00", closes: "23:59:00" },
    { day_of_week: 3, opens: "00:00:00", closes: "06:00:00" },
  ];
  const nightAsap = canServe(v, night, null, "pickup", at("2026-12-01T15:50:00Z")); // 11:50 PM
  check("night store, ASAP at 11:50 PM: ready 12:20 AM in the after-midnight range", nightAsap.ok && nightAsap.readyAt.toISOString() === "2026-12-01T16:20:00.000Z", nightAsap);
  const nyV = { ...v, timezone: "America/New_York" };
  const nyDay: Hours[] = [{ day_of_week: tue, opens: "09:00:00", closes: "17:00:00" }];
  const nyNow = at("2026-12-01T15:00:00Z"); // 10:00 AM in New York, 11:00 PM in Manila
  check("New York store at 10 AM New York time: can serve ASAP", canServe(nyV, nyDay, null, "pickup", nyNow).ok);
  check("New York store, 4:30 PM New York time chosen: can serve", canServe(nyV, nyDay, at("2026-12-01T21:30:00Z"), "pickup", nyNow).ok);
  check("New York store, 5:30 PM New York time: outside hours", reason(canServe(nyV, nyDay, at("2026-12-01T22:30:00Z"), "pickup", nyNow)) === "outside_hours");
  check("ready time is shown in the store's zone", requestedText("2026-12-01T21:30:00Z", "America/New_York") === "For 4:30 PM", requestedText("2026-12-01T21:30:00Z", "America/New_York"));
  const kol = earliestReady(20, "pickup", at("2026-12-01T04:31:00Z")); // 10:01 in Kolkata (+5:30)
  check("half-hour zone (Kolkata): ready times still land on 5-minute marks", localParts(kol, "Asia/Kolkata").seconds % 300 === 0);

  console.log("\nPicking a time");
  const slots = timeSlots(new Date(2026, 11, 1, 10, 7));
  check("at 10:07 the first time is 10:15", slots[0]?.getHours() === 10 && slots[0]?.getMinutes() === 15);
  check("the last time is 11:45 PM, every 15 minutes", slots.at(-1)?.getHours() === 23 && slots.at(-1)?.getMinutes() === 45 && slots.length === 55, slots.length);
  check("on a quarter hour the next one is first (10:15 → 10:30)", timeSlots(new Date(2026, 11, 1, 10, 15))[0]?.getMinutes() === 30);
  check("at 11:50 PM there are no more times today", timeSlots(new Date(2026, 11, 1, 23, 50)).length === 0);
  check("a chosen time that has passed means ASAP", liveChoice(at("2026-12-01T01:00:00Z"), now) === null);
  check("a future time is kept", liveChoice(at("2026-12-01T05:00:00Z"), now)?.toISOString() === "2026-12-01T05:00:00.000Z");
  check("labels: ASAP / Today …", whenLabel(null) === "ASAP" && whenLabel(new Date(2026, 11, 1, 15, 0)).startsWith("Today 3:00"));
  check("orders show ASAP / For 3:00 PM", requestedText(null, MNL) === "ASAP" && requestedText("2026-12-01T07:00:00Z", MNL) === "For 3:00 PM");

  console.log("\nTexts");
  const soon = canServe(v, day, at("2026-12-01T02:15:00Z"), "pickup", now) as Extract<Serve, { ok: false }>;
  check("too soon (short): gives the earliest time", reasonShort(soon, at("2026-12-01T02:15:00Z"), MNL) === "Too soon · earliest 10:30 AM", reasonShort(soon, at("2026-12-01T02:15:00Z"), MNL));
  check("too soon (long): prep time and earliest time", /30 min/.test(reasonText(soon, null, { name: "Ate Test", prep_minutes: 30, timezone: MNL })) && /10:30 AM/.test(reasonText(soon, null, { name: "Ate Test", prep_minutes: 30, timezone: MNL })));
  const shut = canServe(v, day, at("2026-12-01T12:00:00Z"), "pickup", now) as Extract<Serve, { ok: false }>;
  check("outside hours (short): 'Not open at 8:00 PM'", reasonShort(shut, at("2026-12-01T12:00:00Z"), MNL) === "Not open at 8:00 PM");
  const closesFirst = canServe(v, day, null, "pickup", late) as Extract<Serve, { ok: false }>;
  check("ASAP after closing (short): 'Closes before it'd be ready'", reasonShort(closesFirst, null, MNL) === "Closes before it'd be ready");
  check("new place_order codes are known", toPlaceOrderCode("READY_TOO_SOON") === "READY_TOO_SOON" && toPlaceOrderCode("READY_OUTSIDE_HOURS") === "READY_OUTSIDE_HOURS");
  const ctx = { vendorName: "Ate Test", minOrder: 0, subtotal: 100 };
  check("READY_TOO_SOON message names the time", /3:00 PM/.test(placeOrderMessage("READY_TOO_SOON", { ...ctx, when: "3:00 PM" })) && /later time/.test(placeOrderMessage("READY_TOO_SOON", { ...ctx, when: "3:00 PM" })));
  check("READY_OUTSIDE_HOURS message for a time: not open then", /isn't open at 3:00 PM/.test(placeOrderMessage("READY_OUTSIDE_HOURS", { ...ctx, when: "3:00 PM" })));
  check("READY_OUTSIDE_HOURS message for ASAP: closes before ready", /closes before/.test(placeOrderMessage("READY_OUTSIDE_HOURS", { ...ctx, when: null })));
  check("every code has its own non-empty message", PLACE_ORDER_CODES.every((c) => placeOrderMessage(c, ctx).length > 10));

  console.log("\n\"Can serve my time\" filter");
  check("on by default, nothing in the URL", DEFAULT_FILTERS.serve && filtersToParams(DEFAULT_FILTERS).serve === null);
  check("serve=0 turns it off and counts as a filter", parseFilters(new URLSearchParams("serve=0")).serve === false && activeFilterCount({ ...DEFAULT_FILTERS, serve: false }) === 1);
  check("off goes into the URL as serve=0", filtersToParams({ ...DEFAULT_FILTERS, serve: false }).serve === "0");
  const mk = (id: string, extra: Partial<NearbyVendor> = {}): NearbyVendor => ({
    id, name: id, vendor_type: null, tagline: null, area: null, city: null, region: null, country_code: "PH",
    timezone: MNL, offers_pickup: true, offers_delivery: false, delivery_fee: 0, min_order: 0, prep_minutes: 30,
    is_open: true, open_now: true, full_today: false, approx_lat: 0, approx_lng: 0, distance_m: 100, rating_avg: null, rating_count: 0, delivery_radius_km: 3, delivers_here: extra.offers_delivery ?? false, is_demo: false, ...extra,
  });
  const vendors = [
    mk("fast"),
    mk("slow", { prep_minutes: 120 }),
    mk("off", { is_open: false }),
    mk("full", { full_today: true }),
    mk("deliv", { offers_pickup: false, offers_delivery: true, prep_minutes: 40 }),
  ];
  const food = (vendor_id: string): Product => ({
    id: `${vendor_id}-p`, vendor_id, name: "Food", description: null, price: 100, category: "rice",
    emoji: "🍛", photo_url: null, is_available: true, popular: false, has_options: false, options_blocked: null,
  });
  const menu = vendors.map((x) => food(x.id));
  const hours = hoursByVendor(vendors.map((x) => ({ vendor_id: x.id, ...day[0] })));
  const in1h = at("2026-12-01T03:00:00Z"); // 11:00 AM
  const serves = serveAll(vendors, hours, in1h, false, now);
  check("delivery-only store uses delivery timing (40 + 15 min)", listFulfillment(vendors[4]) === "delivery" && serves.get("deliv")?.ok === true);
  const on = applyFilters({ vendors, products: menu }, menu, DEFAULT_FILTERS, null, serves);
  check("on: only stores that can serve 11:00 AM are listed", on.vendors.map((x) => x.id).join() === "fast,deliv", on.vendors.map((x) => x.id));
  check("on: the others are in the 'Can't serve' list, closest to serving first", on.cantServe.map((x) => x.id).join() === "slow,full,off", on.cantServe.map((x) => x.id));
  check("on: food only from stores that can serve", on.products.every((p) => p.vendor_id === "fast" || p.vendor_id === "deliv"));
  const off = applyFilters({ vendors, products: menu }, menu, { ...DEFAULT_FILTERS, serve: false }, null, serves);
  check("off: every store in one list, no 'Can't serve' list", off.vendors.length === 5 && off.cantServe.length === 0);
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
        // FK cascades remove the profile, store, hours, products, orders and outside sales.
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

type TestUser = { id: string; client: SupabaseClient };

async function makeUser(name: string, role: "customer" | "vendor"): Promise<TestUser> {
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

// A time zone where it is between 9 AM and 3 PM right now, so the test store can be open
// for hours around "now" without crossing midnight.
const ZONES = [
  "Asia/Manila", "America/New_York", "Europe/London", "America/Los_Angeles", "Asia/Tokyo",
  "Asia/Kolkata", "Europe/Berlin", "America/Sao_Paulo", "Pacific/Auckland", "Asia/Dubai",
  "America/Chicago", "Australia/Sydney", "Pacific/Honolulu", "Asia/Bangkok",
];
function pickZone(now: Date): string {
  const zone = ZONES.find((z) => {
    const h = localParts(now, z).seconds / 3600;
    return h >= 9 && h < 15;
  });
  if (!zone) throw new Error("No test time zone is at mid-day right now");
  return zone;
}

const hhmm = (seconds: number) => {
  const s = Math.max(0, Math.min(seconds, 23 * 3600 + 59 * 60));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
};
const ceilTo = (d: Date, minutes: number) => new Date(Math.ceil(d.getTime() / (minutes * MIN)) * minutes * MIN);

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const start = new Date();
  const TZ = pickZone(start);
  const local = localParts(start, TZ);
  const opens = hhmm(local.seconds - 2 * 3600);
  const closes = hhmm(local.seconds + 3 * 3600);
  console.log(`\nTest store time zone: ${TZ} (local time ${hhmm(local.seconds)}, open ${opens}–${closes})`);

  const vendor = await makeUser("vendor", "vendor");
  const customer = await makeUser("customer", "customer");
  const other = await makeUser("othervendor", "vendor");

  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: vendor.id,
        name: "Serve Test Kitchen",
        country_code: "NZ",
        timezone: TZ,
        location: `SRID=4326;POINT(${SPOT.lng} ${SPOT.lat})`,
        offers_pickup: true,
        offers_delivery: true,
        delivery_fee: 20,
        min_order: 0,
        prep_minutes: 30,
        is_open: true,
        daily_capacity: 5,
      })
      .select("id, name")
      .single(),
    "insert store",
  );
  testStoreIds.push(store.id);
  const setHours = async (o: string, c: string) => {
    must(await admin.from("operating_hours").delete().eq("vendor_id", store.id), "clear hours");
    must(await admin.from("operating_hours").insert({ vendor_id: store.id, day_of_week: local.dow, opens: o, closes: c }), "insert hours");
  };
  await setHours(opens, closes);
  const product = must(
    await admin
      .from("products")
      .insert({ vendor_id: store.id, name: "Test pancit", price: 90, category: "noodles", emoji: "🍜" })
      .select("id")
      .single(),
    "insert product",
  );

  const order = async (fulfillment: "pickup" | "delivery", readyAt: Date | null) => {
    const placed = await customer.client.rpc("place_order", {
      p_vendor_id: store.id,
      p_fulfillment: fulfillment,
      p_items: [{ product_id: product.id, qty: 1 }],
      p_delivery_address: fulfillment === "delivery" ? "1 Test Road" : null,
      p_note: null,
      p_ready_at: readyAt ? readyAt.toISOString() : null,
      // Step 16: a real spot (a pin) inside the store's delivery area.
      ...(fulfillment === "delivery" ? { p_delivery_lat: SPOT.lat + 0.001, p_delivery_lng: SPOT.lng, p_delivery_source: "pin" } : {}),
    });
    // Step 20: the store accepts each order at once, so this customer never has more than 2
    // waiting (TOO_MANY_PENDING). Accepted orders still count toward the daily limit.
    if (!placed.error) {
      const accepted = await vendor.client.rpc("update_order_status", { p_order_id: Number(placed.data), p_new_status: "accepted", p_reason: null });
      if (accepted.error) throw new Error(`accept order: ${accepted.error.message}`);
    }
    return placed;
  };

  console.log("\nplace_order() with a requested time");
  const asap = await order("pickup", null);
  check("ASAP order is placed", !asap.error && Number(asap.data) >= 1001, asap.error?.message);
  const later = ceilTo(new Date(Date.now() + 2 * 3600_000), 15);
  const placedLater = await order("pickup", later);
  check("an order for a time 2 hours from now is placed", !placedLater.error, placedLater.error?.message);
  const tooSoon = await order("pickup", new Date(Date.now() + 10 * MIN));
  check("10 minutes from now with 30 min prep: READY_TOO_SOON", tooSoon.error?.message === "READY_TOO_SOON", tooSoon.error?.message);
  const past = await order("pickup", new Date(Date.now() - 30 * MIN));
  check("a time that has passed: READY_TOO_SOON", past.error?.message === "READY_TOO_SOON", past.error?.message);
  const afterClose = await order("pickup", new Date(Date.now() + 3.5 * 3600_000));
  check("after closing time: READY_OUTSIDE_HOURS", afterClose.error?.message === "READY_OUTSIDE_HOURS", afterClose.error?.message);
  const tomorrow = await order("pickup", new Date(Date.now() + 24 * 3600_000));
  check("the same time tomorrow: READY_OUTSIDE_HOURS (today only)", tomorrow.error?.message === "READY_OUTSIDE_HOURS", tomorrow.error?.message);
  const in40 = new Date(Date.now() + 40 * MIN);
  const delivSoon = await order("delivery", in40);
  check("delivery 40 minutes from now (30 min prep + 15): READY_TOO_SOON", delivSoon.error?.message === "READY_TOO_SOON", delivSoon.error?.message);
  const pickup40 = await order("pickup", in40);
  check("pickup 40 minutes from now: placed", !pickup40.error, pickup40.error?.message);

  const mine = must(await customer.client.rpc("customer_orders"), "customer_orders") as { id: number; requested_at: string | null }[];
  const byId = new Map(mine.map((o) => [Number(o.id), o]));
  check("ASAP orders save no time (requested_at is null)", byId.get(Number(asap.data))?.requested_at === null);
  check(
    "the customer sees the requested time",
    Date.parse(byId.get(Number(placedLater.data))?.requested_at ?? "") === later.getTime(),
    byId.get(Number(placedLater.data)),
  );
  const theirs = must(await vendor.client.rpc("vendor_orders"), "vendor_orders") as { id: number; requested_at: string | null }[];
  check(
    "the vendor sees the requested time",
    Date.parse(theirs.find((o) => Number(o.id) === Number(placedLater.data))?.requested_at ?? "") === later.getTime(),
  );
  check("the vendor sees ASAP orders as ASAP", theirs.find((o) => Number(o.id) === Number(asap.data))?.requested_at === null);

  console.log("\nThe browser rule agrees with the database");
  const near = await fetchNearby(customer.client, SPOT.lat, SPOT.lng, 1000);
  const nv = near.vendors.find((x) => x.id === store.id);
  const nh = hoursByVendor(near.hours).get(store.id) ?? [];
  check("fetchNearby returns the store and its hours", !!nv && nh.length === 1, near.hours);
  if (nv) {
    check("2 hours from now: can serve (as the database said)", canServe(nv, nh, later, "pickup").ok);
    check("10 minutes from now: too soon (as the database said)", reason(canServe(nv, nh, new Date(Date.now() + 10 * MIN), "pickup")) === "too_soon");
    check("after closing: outside hours (as the database said)", reason(canServe(nv, nh, new Date(Date.now() + 3.5 * 3600_000), "pickup")) === "outside_hours");
  }

  console.log("\nASAP when the store closes before the food is ready");
  await setHours(opens, hhmm(localParts(new Date(), TZ).seconds + 20 * 60));
  const closing = await order("pickup", null);
  check("closes in 20 minutes, 30 min prep: READY_OUTSIDE_HOURS", closing.error?.message === "READY_OUTSIDE_HOURS", closing.error?.message);
  await setHours(opens, closes);

  console.log("\nSold outside Klows");
  const outside = (client: SupabaseClient, delta: number) => client.rpc("change_outside_sales", { p_delta: delta });
  const myStore = async () =>
    (must(await vendor.client.rpc("get_my_vendor"), "get_my_vendor") as { orders_today: number; outside_today: number }[])[0];
  const s0 = await myStore();
  check("starts at 0 outside sales; 3 Klows orders today", s0.outside_today === 0 && s0.orders_today === 3, s0);
  const r1 = await outside(vendor.client, 1);
  const r2 = await outside(vendor.client, 1);
  const r3 = await outside(vendor.client, -1);
  check("+1, +1, −1 gives 1, 2, 1", r1.data === 1 && r2.data === 2 && r3.data === 1, [r1.data, r2.data, r3.data, r1.error?.message]);
  const r4 = await outside(vendor.client, -1);
  const r5 = await outside(vendor.client, -1);
  check("never goes below 0", r4.data === 0 && r5.data === 0, [r4.data, r5.data]);
  const bad = await outside(vendor.client, 5000);
  check("a huge change is refused (INVALID_DELTA)", bad.error?.message === "INVALID_DELTA", bad.error?.message);
  const notVendor = await outside(customer.client, 1);
  check("a customer can't record outside sales (STORE_NOT_FOUND)", notVendor.error?.message === "STORE_NOT_FOUND", notVendor.error?.message);
  const noStore = await outside(other.client, 1);
  check("a vendor without a store gets STORE_NOT_FOUND", noStore.error?.message === "STORE_NOT_FOUND", noStore.error?.message);

  await outside(vendor.client, 1);
  await outside(vendor.client, 1); // 3 Klows orders + 2 outside = 5 = the limit
  const row = must(await admin.from("outside_sales").select("sale_date, qty").eq("vendor_id", store.id), "read outside_sales");
  check("saved on the store's own date", row.length === 1 && row[0].sale_date === localParts(new Date(), TZ).date && row[0].qty === 2, row);
  const s1 = await myStore();
  check("get_my_vendor: 2 outside, 5 used of 5", s1.outside_today === 2 && s1.orders_today === 5, s1);
  const vendorRead = must(await vendor.client.from("outside_sales").select("qty"), "vendor reads outside_sales");
  check("the owner can read their outside sales", vendorRead.length === 1);
  const customerRead = await customer.client.from("outside_sales").select("qty");
  check("a customer sees no outside sales (RLS)", !customerRead.error && (customerRead.data ?? []).length === 0, customerRead.error?.message);
  const otherRead = await other.client.from("outside_sales").select("qty");
  check("another vendor sees none either", !otherRead.error && (otherRead.data ?? []).length === 0);
  const directWrite = await vendor.client.from("outside_sales").update({ qty: 0 }).eq("vendor_id", store.id).select("qty");
  check("direct writes are refused (only change_outside_sales())", !!directWrite.error || (directWrite.data ?? []).length === 0, directWrite.error?.message);
  const directInsert = await customer.client.from("outside_sales").insert({ vendor_id: store.id, sale_date: "2026-01-01", qty: 999 });
  check("a customer can't insert outside sales", !!directInsert.error);

  const fullView = (must(await customer.client.rpc("get_vendor", { p_vendor_id: store.id }), "get_vendor") as { full_today: boolean }[])[0];
  check("the customer sees the store as full today", fullView?.full_today === true, fullView);
  const fullNear = (await fetchNearby(customer.client, SPOT.lat, SPOT.lng, 1000)).vendors.find((x) => x.id === store.id);
  check("… on Browse too (nearby_vendors)", fullNear?.full_today === true);
  if (fullNear) check("… so it can't serve: full", reason(canServe(fullNear, nh, null, "pickup")) === "full");
  const refused = await order("pickup", null);
  check("place_order says FULLY_BOOKED", refused.error?.message === "FULLY_BOOKED", refused.error?.message);
  await outside(vendor.client, -1);
  const reopened = await order("pickup", null);
  check("one outside sale less: orders work again", !reopened.error, reopened.error?.message);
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
      if (testStoreIds.length) {
        const { count } = await admin.from("vendors").select("id", { count: "exact", head: true }).in("id", testStoreIds);
        const { count: sales } = await admin.from("outside_sales").select("vendor_id", { count: "exact", head: true }).in("vendor_id", testStoreIds);
        check("cleanup: the test store, its orders and outside sales are gone", count === 0 && sales === 0, { count, sales });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
