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
// Step 21 (pre-orders): unit tests for ordering while the store is closed for a time later
//   today (prep from opening, ASAP refused, tomorrow refused, night stores across midnight,
//   the texts and the "Pre-order" tag), then place_order() on a store that opens later
//   today and on a night store (6 PM – 2 AM in its own zone): preorder saved and shown to
//   both sides, the vendor's notification, opens_at in the store lists, and the daily
//   limit counted on the store's own day (last night's after-midnight orders count today,
//   yesterday's evening ones don't).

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
  nextOpenToday,
  requestedText,
  serveAll,
  timeSlots,
  wantedText,
  whenLabel,
  type Serve,
  type ServeVendor,
} from "../src/lib/serve-time.ts";
import {
  STATUS_WHY,
  canAddToCart,
  canOrder,
  fetchNearby,
  hoursByVendor,
  vendorStatus,
  type Hours,
  type NearbyVendor,
  type Product,
} from "../src/lib/vendors.ts";
import { cartProblems, type Cart } from "../src/lib/cart.ts";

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

  preorderUnitTests(v);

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
    is_open: true, open_now: true, full_today: false, approx_lat: 0, approx_lng: 0, distance_m: 100, rating_avg: null, rating_count: 0, delivery_radius_km: 3, delivers_here: extra.offers_delivery ?? false, is_demo: false, opens_at: null, ...extra,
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

// Step 21: pre-orders.
function preorderUnitTests(v: ServeVendor) {
  const MNL = "Asia/Manila";
  const tue = 2;
  const day: Hours[] = [{ day_of_week: tue, opens: "10:00:00", closes: "19:00:00" }];
  const shut = { ...v, open_now: false }; // switched on, outside its hours
  const early = at("2026-12-01T00:00:00Z"); // 8:00 AM Tuesday in Manila

  console.log("\nPre-orders (Step 21)");
  check("next opening today: 10:00 AM", nextOpenToday(day, MNL, early)?.toISOString() === "2026-12-01T02:00:00.000Z", nextOpenToday(day, MNL, early));
  check("no next opening after the last range opened", nextOpenToday(day, MNL, at("2026-12-01T03:00:00Z")) === null);
  check("another day's hours don't count as an opening today", nextOpenToday([{ ...day[0], day_of_week: 3 }], MNL, early) === null);
  const asap = canServe(shut, day, null, "pickup", early);
  check(
    "8 AM, opens 10 AM, ASAP: opens_later, opening 10:00, earliest 10:30",
    !asap.ok && asap.reason === "opens_later" && asap.opensAt?.toISOString() === "2026-12-01T02:00:00.000Z" && asap.earliest.toISOString() === "2026-12-01T02:30:00.000Z",
    asap,
  );
  const noon = canServe(shut, day, at("2026-12-01T04:00:00Z"), "pickup", early);
  check("8 AM, 12:00 PM chosen: can serve as a pre-order", noon.ok && noon.preorder && noon.readyAt.toISOString() === "2026-12-01T04:00:00.000Z", noon);
  check("pre-order at 10:00 AM (opening, no prep yet): too soon", reason(canServe(shut, day, at("2026-12-01T02:00:00Z"), "pickup", early)) === "too_soon");
  check("pre-order at 10:15 AM: too soon (prep starts at opening)", reason(canServe(shut, day, at("2026-12-01T02:15:00Z"), "pickup", early)) === "too_soon");
  check("pre-order at 10:30 AM: can serve", canServe(shut, day, at("2026-12-01T02:30:00Z"), "pickup", early).ok);
  check("delivery pre-order at 10:40 AM: too soon (+15 min)", reason(canServe(shut, day, at("2026-12-01T02:40:00Z"), "delivery", early)) === "too_soon");
  check("delivery pre-order at 10:45 AM: can serve", canServe(shut, day, at("2026-12-01T02:45:00Z"), "delivery", early).ok);
  check("pre-order after closing (8 PM): outside hours", reason(canServe(shut, day, at("2026-12-01T12:00:00Z"), "pickup", early)) === "outside_hours");
  check(
    "pre-order for tomorrow noon: outside hours (later today only)",
    reason(canServe(shut, [...day, { ...day[0], day_of_week: 3 }], at("2026-12-02T04:00:00Z"), "pickup", early)) === "outside_hours",
  );
  check("store switched off: closed (no pre-orders)", reason(canServe({ ...shut, is_open: false }, day, at("2026-12-01T04:00:00Z"), "pickup", early)) === "closed");
  check("full for today: full (pre-orders count toward the limit)", reason(canServe({ ...shut, full_today: true }, day, at("2026-12-01T04:00:00Z"), "pickup", early)) === "full");
  check("after its last hours today: closed now", reason(canServe(shut, day, at("2026-12-01T12:30:00Z"), "pickup", at("2026-12-01T12:00:00Z"))) === "closed_now");
  const openNow = canServe(v, day, at("2026-12-01T04:00:00Z"), "pickup", at("2026-12-01T02:00:00Z"));
  check("a store open now: a later time is not a pre-order", openNow.ok && !openNow.preorder);
  const split: Hours[] = [
    { day_of_week: tue, opens: "10:00:00", closes: "12:00:00" },
    { day_of_week: tue, opens: "14:00:00", closes: "17:00:00" },
  ];
  const lunchBreak = at("2026-12-01T04:30:00Z"); // 12:30 PM, closed until 2 PM
  check("closed for a break: next opening 2:00 PM", nextOpenToday(split, MNL, lunchBreak)?.toISOString() === "2026-12-01T06:00:00.000Z");
  check("… 3:00 PM chosen: a pre-order", (() => { const s = canServe(shut, split, at("2026-12-01T07:00:00Z"), "pickup", lunchBreak); return s.ok && s.preorder; })());
  check("… 2:15 PM chosen: too soon (2:30 PM earliest)", reason(canServe(shut, split, at("2026-12-01T06:15:00Z"), "pickup", lunchBreak)) === "too_soon");

  console.log("\nPre-orders at a night store across midnight (6 PM – 2 AM)");
  const night: Hours[] = [
    { day_of_week: tue, opens: "18:00:00", closes: "23:59:00" },
    { day_of_week: 3, opens: "00:00:00", closes: "02:00:00" },
    { day_of_week: 3, opens: "18:00:00", closes: "23:59:00" },
  ];
  const afternoon = at("2026-12-01T07:00:00Z"); // 3:00 PM Tuesday
  check("3 PM: ASAP is opens_later (6:00 PM)", (() => { const s = canServe(shut, night, null, "pickup", afternoon); return !s.ok && s.reason === "opens_later" && s.opensAt?.toISOString() === "2026-12-01T10:00:00.000Z"; })());
  check("3 PM: 7:00 PM today is a pre-order", (() => { const s = canServe(shut, night, at("2026-12-01T11:00:00Z"), "pickup", afternoon); return s.ok && s.preorder; })());
  check("3 PM: 11:30 PM today is a pre-order", canServe(shut, night, at("2026-12-01T15:30:00Z"), "pickup", afternoon).ok);
  check("3 PM: 1:00 AM (tomorrow in the store's zone): outside hours", reason(canServe(shut, night, at("2026-12-01T17:00:00Z"), "pickup", afternoon)) === "outside_hours");
  const halfPastMidnight = at("2026-12-01T16:30:00Z"); // 12:30 AM Wednesday, open
  check("12:30 AM (open, after midnight): 1:30 AM is not a pre-order", (() => { const s = canServe(v, night, at("2026-12-01T17:30:00Z"), "pickup", halfPastMidnight); return s.ok && !s.preorder; })());
  const threeAm = at("2026-12-01T19:00:00Z"); // 3:00 AM Wednesday, closed until 6 PM
  check("3 AM Wednesday: next opening is 6:00 PM Wednesday", nextOpenToday(night, MNL, threeAm)?.toISOString() === "2026-12-02T10:00:00.000Z");
  check("3 AM Wednesday: 7:00 PM Wednesday is a pre-order", (() => { const s = canServe(shut, night, at("2026-12-02T11:00:00Z"), "pickup", threeAm); return s.ok && s.preorder; })());
  const ny = canServe({ ...shut, timezone: "America/New_York" }, [{ day_of_week: tue, opens: "18:00:00", closes: "23:59:00" }], at("2026-12-02T00:00:00Z"), "pickup", at("2026-12-01T15:00:00Z"));
  check("New York night store at 10 AM New York time: 7:00 PM New York time is a pre-order", ny.ok && ny.preorder, ny);

  console.log("\nPre-order texts and statuses");
  const opensLater = asap as Extract<Serve, { ok: false }>;
  check("short reason: 'Pick a time to pre-order'", reasonShort(opensLater, null, MNL) === "Pick a time to pre-order");
  const long = reasonText(opensLater, null, { name: "Ate Test", prep_minutes: 30, timezone: MNL });
  check("long reason names the opening and the earliest time", /opens at 10:00 AM/.test(long) && /10:30 AM/.test(long) && /pre-order/.test(long), long);
  const soonLong = reasonText(canServe(shut, day, at("2026-12-01T02:15:00Z"), "pickup", early) as Extract<Serve, { ok: false }>, at("2026-12-01T02:15:00Z"), { name: "Ate Test", prep_minutes: 30, timezone: MNL });
  check("too soon before opening says it opens at 10:00 AM (no 'or ASAP')", /opens at 10:00 AM/.test(soonLong) && !/ASAP/.test(soonLong), soonLong);
  check("vendor: 'Pre-order · For 12:00 PM'", wantedText("2026-12-01T04:00:00Z", MNL, true) === "Pre-order · For 12:00 PM");
  check("not a pre-order: 'For 12:00 PM' / ASAP", wantedText("2026-12-01T04:00:00Z", MNL) === "For 12:00 PM" && wantedText(null, MNL, true) === "ASAP");
  const s = { is_open: true, open_now: false, full_today: false };
  check("status: opens later today = preorder", vendorStatus({ ...s, opens_at: "2026-12-01T02:00:00Z" }) === "preorder");
  check("status: no more hours today = closed now", vendorStatus({ ...s, opens_at: null }) === "closed_now");
  check("status: opens later but full = full", vendorStatus({ ...s, full_today: true, opens_at: "2026-12-01T02:00:00Z" }) === "full");
  check("status: switched off = closed", vendorStatus({ ...s, is_open: false, opens_at: null }) === "closed");
  check("a pre-order store takes food into the cart", canAddToCart({ ...s, opens_at: "2026-12-01T02:00:00Z" }) && !canAddToCart({ ...s, opens_at: null }));
  check("… but isn't 'open now' (the Open now filter stays strict)", !canOrder({ ...s, opens_at: "2026-12-01T02:00:00Z" }));
  const cart: Cart = {
    vendorId: "v",
    vendorName: "Ate Test",
    items: [{ key: "p", productId: "p", name: "Food", price: 100, qty: 1, emoji: "🍛", category: "rice", options: [] }],
  };
  const products = [{ id: "p", vendor_id: "v", is_available: true }];
  check("cart: a pre-order store doesn't block checkout", cartProblems(cart, { name: "Ate Test", min_order: 0, status: "preorder" }, products, STATUS_WHY).blocking.length === 0);
  check("cart: closed now (no more hours) still blocks", cartProblems(cart, { name: "Ate Test", min_order: 0, status: "closed_now" }, products, STATUS_WHY).blocking.length === 1);
  check("OUTSIDE_HOURS message offers a pre-order", /pre-order/.test(placeOrderMessage("OUTSIDE_HOURS", { vendorName: "Ate Test", minOrder: 0, subtotal: 100 })));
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

// The moment a local wall time ("2026-12-01", "19:00") happens in a time zone.
function atLocal(date: string, hhmm: string, timeZone: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = localParts(new Date(guess), timeZone);
  const [py, pm, pd] = p.date.split("-").map(Number);
  const shown = Date.UTC(py, pm - 1, pd) + p.seconds * 1000;
  return new Date(guess - (shown - guess));
}
const dayBefore = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const dayAfter = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

// Step 21: pre-orders against the database.
async function preorderDatabaseTests() {
  const start = new Date();
  const TZ = pickZone(start); // mid-day there: 9 AM – 3 PM
  const local = localParts(start, TZ);
  const opens = hhmm(local.seconds + 2 * 3600); // opens in about 2 hours
  const closes = hhmm(local.seconds + 5 * 3600);
  console.log(`\nPre-orders: store time zone ${TZ} (local time ${hhmm(local.seconds)}, opens ${opens}–${closes})`);

  const vendor = await makeUser("prevendor", "vendor");
  const nightVendor = await makeUser("nightvendor", "vendor");
  const customer = await makeUser("precustomer", "customer");
  const product = async (storeId: string) =>
    must(
      await admin.from("products").insert({ vendor_id: storeId, name: "Test silog", price: 90, category: "rice", emoji: "🍳" }).select("id").single(),
      "insert product",
    );
  const makeStore = async (owner: TestUser, name: string, lngShift: number, capacity: number) => {
    const store = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: owner.id, name, country_code: "NZ", timezone: TZ,
          location: `SRID=4326;POINT(${SPOT.lng + lngShift} ${SPOT.lat})`,
          offers_pickup: true, offers_delivery: true, delivery_fee: 20, min_order: 0, prep_minutes: 30,
          is_open: true, daily_capacity: capacity, delivery_radius_km: 3,
        })
        .select("id, name")
        .single(),
      "insert store",
    );
    testStoreIds.push(store.id);
    return store;
  };

  // --- A store that opens later today ---
  const store = await makeStore(vendor, "Pre-order Test Kitchen", 0.02, 10);
  must(await admin.from("operating_hours").insert({ vendor_id: store.id, day_of_week: local.dow, opens, closes }), "insert hours");
  const food = await product(store.id);
  const opening = atLocal(local.date, opens, TZ);
  const place = (client: SupabaseClient, storeId: string, foodId: string, readyAt: Date | null, fulfillment: "pickup" | "delivery" = "pickup") =>
    client.rpc("place_order", {
      p_vendor_id: storeId,
      p_fulfillment: fulfillment,
      p_items: [{ product_id: foodId, qty: 1 }],
      p_delivery_address: fulfillment === "delivery" ? "1 Test Road" : null,
      p_note: null,
      p_ready_at: readyAt ? readyAt.toISOString() : null,
      ...(fulfillment === "delivery" ? { p_delivery_lat: SPOT.lat, p_delivery_lng: SPOT.lng + 0.02, p_delivery_source: "pin" } : {}),
    });
  // Accept each placed order at once (the 2-pending limit, Step 20); accepted orders still
  // count toward the daily limit. A vendor may accept while outside their hours.
  const accept = async (owner: TestUser, placed: { data: unknown; error: { message: string } | null }) => {
    if (placed.error) return;
    const res = await owner.client.rpc("update_order_status", { p_order_id: Number(placed.data), p_new_status: "accepted", p_reason: null });
    if (res.error) throw new Error(`accept order: ${res.error.message}`);
  };

  const view = (must(await customer.client.rpc("get_vendor", { p_vendor_id: store.id }), "get_vendor") as NearbyVendor[])[0];
  check("get_vendor: closed now, opens_at = today's opening", view?.open_now === false && Date.parse(view?.opens_at ?? "") === opening.getTime(), [view?.opens_at, opening]);
  check("… so its status is 'preorder'", !!view && vendorStatus(view) === "preorder");
  const near = await fetchNearby(customer.client, SPOT.lat, SPOT.lng + 0.02, 1000);
  const nv = near.vendors.find((x) => x.id === store.id);
  check("nearby_vendors: the same opens_at", Date.parse(nv?.opens_at ?? "") === opening.getTime(), nv?.opens_at);
  const favAdd = await customer.client.from("favorites").insert({ vendor_id: store.id });
  const favs = must(await customer.client.rpc("my_favorites", { lat: SPOT.lat, lng: SPOT.lng }), "my_favorites") as NearbyVendor[];
  check("my_favorites: the same opens_at", !favAdd.error && Date.parse(favs.find((x) => x.id === store.id)?.opens_at ?? "") === opening.getTime(), favAdd.error?.message);
  const nh = hoursByVendor(near.hours).get(store.id) ?? [];
  check("the browser's next opening agrees with the database", nextOpenToday(nh, TZ, new Date())?.getTime() === opening.getTime());

  const asap = await place(customer.client, store.id, food.id, null);
  check("ASAP while closed: OUTSIDE_HOURS", asap.error?.message === "OUTSIDE_HOURS", asap.error?.message);
  const atOpening = await place(customer.client, store.id, food.id, opening);
  check("pre-order for the opening time itself: READY_TOO_SOON (prep starts at opening)", atOpening.error?.message === "READY_TOO_SOON", atOpening.error?.message);
  const delivery40 = await place(customer.client, store.id, food.id, new Date(opening.getTime() + 40 * MIN), "delivery");
  check("delivery 40 min after opening: READY_TOO_SOON (30 + 15 min)", delivery40.error?.message === "READY_TOO_SOON", delivery40.error?.message);
  const tomorrow = await place(customer.client, store.id, food.id, new Date(opening.getTime() + 24 * 3600_000 + 60 * MIN));
  check("pre-order for tomorrow: READY_OUTSIDE_HOURS (later today only)", tomorrow.error?.message === "READY_OUTSIDE_HOURS", tomorrow.error?.message);
  const afterClose = await place(customer.client, store.id, food.id, new Date(opening.getTime() + 3.5 * 3600_000));
  check("pre-order after closing: READY_OUTSIDE_HOURS", afterClose.error?.message === "READY_OUTSIDE_HOURS", afterClose.error?.message);

  const wanted = new Date(opening.getTime() + 60 * MIN);
  if (nv) {
    const sv = canServe(nv, nh, wanted, "pickup");
    check("the browser rule: an hour after opening is a pre-order", sv.ok && sv.preorder, sv);
    check("the browser rule: ASAP is opens_later", reason(canServe(nv, nh, null, "pickup")) === "opens_later");
  }
  const pre = await place(customer.client, store.id, food.id, wanted);
  check("pre-order an hour after opening: placed", !pre.error, pre.error?.message);
  const preId = Number(pre.data);

  const mine = (must(await customer.client.rpc("customer_orders", { p_order_id: preId }), "customer_orders") as { preorder: boolean; requested_at: string }[])[0];
  check("the customer's order is marked as a pre-order, with its time", mine?.preorder === true && Date.parse(mine.requested_at) === wanted.getTime(), mine);
  const theirs = (must(await vendor.client.rpc("vendor_orders", { p_order_id: preId }), "vendor_orders") as { preorder: boolean }[])[0];
  check("the vendor sees it as a pre-order", theirs?.preorder === true, theirs);
  const note = must(
    await vendor.client.from("notifications").select("kind, body").eq("order_id", preId).eq("kind", "new_order"),
    "vendor notifications",
  ) as { body: string }[];
  const expected = wantedText(wanted.toISOString(), TZ, true);
  check(`the vendor's new-order notification says "${expected}"`, note.length === 1 && note[0].body.endsWith(expected), note);
  const direct = await customer.client.from("orders").select("id, preorder").eq("id", preId).single();
  check("orders.preorder is readable by the order's customer", direct.data?.preorder === true, direct.error?.message);
  const forged = await customer.client.from("orders").update({ preorder: false }).eq("id", preId).select("id");
  check("nobody can change preorder directly", !!forged.error || (forged.data ?? []).length === 0, forged.error?.message);
  await accept(vendor, pre);
  const first30 = await place(customer.client, store.id, food.id, new Date(opening.getTime() + 30 * MIN));
  check("pre-order 30 min after opening (exactly the earliest): placed", !first30.error, first30.error?.message);
  await accept(vendor, first30);
  const preDelivery = await place(customer.client, store.id, food.id, new Date(opening.getTime() + 45 * MIN), "delivery");
  check("delivery pre-order 45 min after opening: placed", !preDelivery.error, preDelivery.error?.message);
  await accept(vendor, preDelivery);

  must(await admin.from("vendors").update({ is_open: false }).eq("id", store.id), "switch the store off");
  const switchedOff = await place(customer.client, store.id, food.id, wanted);
  check("store switched off: STORE_CLOSED (no pre-orders)", switchedOff.error?.message === "STORE_CLOSED", switchedOff.error?.message);
  const offView = (must(await customer.client.rpc("get_vendor", { p_vendor_id: store.id }), "get_vendor") as NearbyVendor[])[0];
  check("… and opens_at is null (status 'closed')", offView?.opens_at === null && vendorStatus(offView) === "closed", offView?.opens_at);
  must(await admin.from("vendors").update({ is_open: true, daily_capacity: 3 }).eq("id", store.id), "limit 3 a day");
  const full = await place(customer.client, store.id, food.id, wanted);
  check("3 pre-orders today with a limit of 3: FULLY_BOOKED", full.error?.message === "FULLY_BOOKED", full.error?.message);
  const fullView = (must(await customer.client.rpc("get_vendor", { p_vendor_id: store.id }), "get_vendor") as NearbyVendor[])[0];
  check("… and the customer sees it as full", fullView?.full_today === true && vendorStatus(fullView) === "full");

  const openStore = (must(await admin.from("orders").select("id, preorder").neq("vendor_id", store.id).in("vendor_id", testStoreIds), "orders at the open store") as { preorder: boolean }[]);
  check("orders placed while a store was open are not pre-orders", openStore.length > 0 && openStore.every((o) => o.preorder === false), openStore.length);

  // --- A night store: 6 PM – 2 AM in its own zone (6 PM – 11:59 PM, then 12 AM – 2 AM) ---
  const night = await makeStore(nightVendor, "Night Pre-order Kitchen", 0.04, 3);
  const tomorrowDow = (local.dow + 1) % 7;
  const yesterdayDow = (local.dow + 6) % 7;
  must(
    await admin.from("operating_hours").insert([
      { vendor_id: night.id, day_of_week: yesterdayDow, opens: "18:00", closes: "23:59" },
      { vendor_id: night.id, day_of_week: local.dow, opens: "00:00", closes: "02:00" },
      { vendor_id: night.id, day_of_week: local.dow, opens: "18:00", closes: "23:59" },
      { vendor_id: night.id, day_of_week: tomorrowDow, opens: "00:00", closes: "02:00" },
    ]),
    "night hours",
  );
  const nightFood = await product(night.id);
  const evening = atLocal(local.date, "18:00", TZ);
  const nightView = (must(await customer.client.rpc("get_vendor", { p_vendor_id: night.id }), "get_vendor") as NearbyVendor[])[0];
  check("night store at mid-day: closed, opens at 6:00 PM its time", nightView?.open_now === false && Date.parse(nightView?.opens_at ?? "") === evening.getTime(), nightView?.opens_at);
  const nightAsap = await place(customer.client, night.id, nightFood.id, null);
  check("night store, ASAP at mid-day: OUTSIDE_HOURS", nightAsap.error?.message === "OUTSIDE_HOURS", nightAsap.error?.message);
  const sevenPm = await place(customer.client, night.id, nightFood.id, atLocal(local.date, "19:00", TZ));
  check("night store, 7:00 PM today: placed as a pre-order", !sevenPm.error, sevenPm.error?.message);
  await accept(nightVendor, sevenPm);
  const sixFifteen = await place(customer.client, night.id, nightFood.id, atLocal(local.date, "18:15", TZ));
  check("night store, 6:15 PM (opens 6 PM, 30 min prep): READY_TOO_SOON", sixFifteen.error?.message === "READY_TOO_SOON", sixFifteen.error?.message);
  const oneAm = await place(customer.client, night.id, nightFood.id, atLocal(dayAfter(local.date), "01:00", TZ));
  check("night store, 1:00 AM tonight (tomorrow in its zone): READY_OUTSIDE_HOURS", oneAm.error?.message === "READY_OUTSIDE_HOURS", oneAm.error?.message);
  const nightOrders = must(await nightVendor.client.rpc("vendor_orders"), "vendor_orders") as { preorder: boolean; requested_at: string }[];
  check("the night vendor sees the 7:00 PM order as a pre-order", nightOrders.length === 1 && nightOrders[0].preorder === true, nightOrders);

  // The daily limit counts the store's own calendar day: last night's order at 12:30 AM
  // (today in its zone) counts, yesterday evening's at 11:30 PM doesn't.
  const pastOrder = (createdAt: Date) => ({
    customer_id: customer.id, vendor_id: night.id, fulfillment: "pickup", delivery_address: null,
    subtotal: 90, delivery_fee: 0, total: 90, payment_method: "cash", status: "completed", note: null,
    created_at: createdAt.toISOString(), updated_at: createdAt.toISOString(), ended_at: createdAt.toISOString(), requested_at: null,
  });
  must(
    await admin.from("orders").insert([
      pastOrder(atLocal(dayBefore(local.date), "23:30", TZ)),
      pastOrder(atLocal(local.date, "00:30", TZ)),
    ]),
    "insert last night's orders",
  );
  const count = (must(await nightVendor.client.rpc("get_my_vendor"), "get_my_vendor") as { orders_today: number }[])[0];
  check("orders today in the store's zone: the 12:30 AM one and the 7:00 PM pre-order (not 11:30 PM yesterday)", count?.orders_today === 2, count);
  const third = await place(customer.client, night.id, nightFood.id, atLocal(local.date, "21:00", TZ));
  check("night store, 9:00 PM: placed (3rd of 3 today)", !third.error, third.error?.message);
  await accept(nightVendor, third);
  const fourth = await place(customer.client, night.id, nightFood.id, atLocal(local.date, "22:00", TZ));
  check("night store, 10:00 PM: FULLY_BOOKED (limit 3 on its own day)", fourth.error?.message === "FULLY_BOOKED", fourth.error?.message);
}

async function main() {
  unitTests();
  await databaseTests();
  await preorderDatabaseTests();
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
