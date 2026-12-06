// Recommendations and vendor Insights test (Step 12). Run with: npm run test:insights
//
// Part 1 (unit): the Home list rules in src/lib/recommendations.ts (Best seller badge, Best
//   sellers, Order again, Most loved, Popular near you) and the Insights helpers in
//   src/lib/insights.ts (bar sizes, labels, texts, parsing).
// Part 2 (database): best_sellers(), store_best_sellers(), popular_near_you(), order_again()
//   and vendor_insights() on known past orders: only completed orders in the last 30 days
//   count; the radius limits the lists; the public functions return ranks and never counts;
//   order_again() returns only the caller's own food; vendor_insights() returns exactly the
//   numbers worked out here from the same orders, in the store's own time zone
//   (Pacific/Honolulu, not Manila), and only for the caller's own store.
//   Uses ONLY its own throwaway users and stores (@klows-insighttest.test), placed in the
//   ocean far from every demo store. Everything it creates is deleted at the end, even when
//   a check fails or the run stops early. SUPABASE_SECRET_KEY is used only for setup
//   (stores, products and past orders, inserted as history like the seed) and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  barPercent,
  busiestHour,
  dayLabels,
  hourLabel,
  parseInsights,
  repeatText,
  totalFor,
} from "../src/lib/insights.ts";
import {
  bestSellerIds,
  homeBestSellers,
  homeOrderAgain,
  mostLoved,
  popularNearYou,
  type PastItem,
  type ProductRank,
  type StoreRank,
} from "../src/lib/recommendations.ts";
import { fetchNearby, type NearbyVendor, type Product } from "../src/lib/vendors.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-insighttest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-insighttest.")) throw new Error("Unsafe test domain");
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// Part 1: unit tests

function vendor(id: string, over: Partial<NearbyVendor> = {}): NearbyVendor {
  return {
    id,
    name: id,
    vendor_type: null,
    tagline: null,
    area: null,
    city: null,
    region: null,
    country_code: "PH",
    timezone: "Asia/Manila",
    offers_pickup: true,
    offers_delivery: false,
    delivery_fee: 0,
    min_order: 0,
    prep_minutes: 20,
    is_open: true,
    open_now: true,
    full_today: false,
    approx_lat: 0,
    approx_lng: 0,
    distance_m: 0,
    rating_avg: null,
    rating_count: 0,
    delivery_radius_km: 3,
    delivers_here: over.offers_delivery ?? false, // Step 16: a delivering store delivers here unless a test says not
    is_demo: false,
    opens_at: null,
    ...over,
  };
}

function product(id: string, vendorId: string, over: Partial<Product> = {}): Product {
  return {
    id,
    vendor_id: vendorId,
    name: id,
    description: null,
    price: 100,
    category: "rice",
    emoji: "🍛",
    photo_url: null,
    is_available: true,
    popular: false,
    has_options: false,
    options_blocked: null,
    ...over,
  };
}

const ids = (list: { product: Product }[]) => list.map((x) => x.product.id).join(",");
const vids = (list: { id: string }[]) => list.map((x) => x.id).join(",");

function unitTests() {
  const vendors = [
    vendor("open1", { distance_m: 100 }),
    vendor("shut", { distance_m: 200, is_open: false }),
    vendor("open2", { distance_m: 300 }),
  ];
  const products = [
    product("p1", "open1"),
    product("p2", "open1", { is_available: false }),
    product("p3", "shut"),
    product("p4", "open2"),
    product("p5", "open2"),
  ];
  const data = { vendors, products };

  console.log("\nBest seller badge");
  const ranks: ProductRank[] = [
    { product_id: "p1", vendor_id: "open1", sales_rank: 3, store_rank: 1 },
    { product_id: "p3", vendor_id: "shut", sales_rank: 1, store_rank: 1 },
    { product_id: "p4", vendor_id: "open2", sales_rank: 2, store_rank: 3 },
    { product_id: "p5", vendor_id: "open2", sales_rank: 4, store_rank: 4 },
    { product_id: "gone", vendor_id: "far", sales_rank: 5, store_rank: 1 },
  ];
  const badge = bestSellerIds(ranks);
  check("a store's top 3 get the badge", badge.has("p1") && badge.has("p3") && badge.has("p4"));
  check("the 4th best in a store doesn't", !badge.has("p5"));

  console.log("\nHome: Best sellers");
  const best = homeBestSellers(ranks, data);
  check("best first, but food you can order now before a closed store's food", ids(best) === "p4,p1,p5,p3", ids(best));
  check("food that isn't in range (not loaded) is left out", !best.some((x) => x.product.id === "gone"));
  check("the limit applies", homeBestSellers(ranks, data, 2).length === 2);
  check("no sales near you = empty (the section hides)", homeBestSellers([], data).length === 0);

  console.log("\nHome: Order again");
  const past: PastItem[] = [
    { product_id: "p1", vendor_id: "open1", last_ordered_at: "2026-11-20T10:00:00Z" },
    { product_id: "p4", vendor_id: "open2", last_ordered_at: "2026-11-28T10:00:00Z" },
    { product_id: "p2", vendor_id: "open1", last_ordered_at: "2026-11-29T10:00:00Z" },
    { product_id: "far-away", vendor_id: "x", last_ordered_at: "2026-11-30T10:00:00Z" },
  ];
  const again = homeOrderAgain(past, data);
  check("most recent first, unavailable food after food you can order", ids(again) === "p4,p1,p2", ids(again));
  check("food from stores out of range is left out", !again.some((x) => x.product.id === "far-away"));
  check("no past orders = empty (the section hides)", homeOrderAgain([], data).length === 0);

  console.log("\nHome: Most loved");
  const rated = [
    vendor("new5", { rating_avg: 5, rating_count: 2 }),
    vendor("ok", { rating_avg: 3.9, rating_count: 50 }),
    vendor("good", { rating_avg: 4.2, rating_count: 8 }),
    vendor("best", { rating_avg: 4.9, rating_count: 3 }),
    vendor("best-many", { rating_avg: 4.9, rating_count: 30 }),
  ];
  check(
    "rated stores (3+ reviews) at 4.0 or more, best first, more reviews first on a tie",
    vids(mostLoved(rated)) === "best-many,best,good",
    vids(mostLoved(rated)),
  );
  check("a New store (2 reviews) and a 3.9 store are left out", !mostLoved(rated).some((v) => v.id === "new5" || v.id === "ok"));

  console.log("\nHome: Popular near you");
  const pop: StoreRank[] = [
    { vendor_id: "open2", popular_rank: 1 },
    { vendor_id: "open1", popular_rank: 2 },
    { vendor_id: "elsewhere", popular_rank: 3 },
  ];
  check("by rank; stores without orders are left out", vids(popularNearYou(vendors, pop)) === "open2,open1", vids(popularNearYou(vendors, pop)));
  check("the limit applies", popularNearYou(vendors, pop, 1).length === 1);

  console.log("\nInsights helpers");
  check("bar: biggest = 100%", barPercent(8, 8) === 100);
  check("bar: half = 50%", barPercent(4, 8) === 50);
  check("bar: tiny but not zero is at least 4%", barPercent(1, 100) === 4);
  check("bar: zero (or nothing at all) = 0%", barPercent(0, 8) === 0 && barPercent(0, 0) === 0);
  check("hour labels: 6 PM – 7 PM, 12 AM – 1 AM, 11 AM – 12 PM, 11 PM – 12 AM",
    hourLabel(18) === "6 PM – 7 PM" && hourLabel(0) === "12 AM – 1 AM" && hourLabel(11) === "11 AM – 12 PM" && hourLabel(23) === "11 PM – 12 AM",
    [hourLabel(18), hourLabel(0), hourLabel(11), hourLabel(23)]);
  check("busiest hour: the most orders, the earliest on a tie",
    busiestHour([{ hour: 11, orders: 3 }, { hour: 12, orders: 5 }, { hour: 18, orders: 5 }]) === 12);
  check("busiest hour: none without orders", busiestHour([]) === null);
  check("day labels: 2026-12-01 = Tue, Dec 1", same(dayLabels("2026-12-01"), { weekday: "Tue", short: "Dec 1" }), dayLabels("2026-12-01"));
  check("repeat text: 4 of 12 customers ordered more than once", repeatText(12, 4) === "4 of 12 customers ordered more than once.");
  check("repeat text: 1 customer, no repeat orders yet", repeatText(1, 0) === "1 customer, no repeat orders yet.");
  check("repeat text: no customers", repeatText(0, 0) === "No customers in the last 30 days yet.");
  const parsed = parseInsights({
    timezone: "Asia/Manila",
    today: "2026-12-01",
    totals: [{ days: 1, orders: "2", sales: "150.50" }],
    per_day: [{ date: "2026-12-01", orders: 2, sales: "150.50" }],
    top_items: [{ name: "Adobo", qty: "3", orders: 2, sales: "300.00" }],
    hours: null,
    customers: 2,
    repeat_customers: 1,
    outside_today: 4,
  });
  check("parsing: number strings become numbers", parsed.totals[0].sales === 150.5 && parsed.top_items[0].qty === 3 && parsed.top_items[0].sales === 300);
  check("parsing: a missing list is empty", same(parsed.hours, []));
  check("a missing total is zero", same(totalFor(parsed, 30), { days: 30, orders: 0, sales: 0 }));
}

// ---------------------------------------------------------------------------
// Part 2: database tests (throwaway stores only)

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        // FK cascades remove the profile, store, hours, products and orders.
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

async function makeUser(name: string, role: "customer" | "vendor"): Promise<{ id: string; client: SupabaseClient }> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Test ${name}` },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: created.data.user.id, client };
}

// A point in the South Atlantic, far from every demo store and the other suites' stores.
const SPOT = { lat: -28, lng: -14 };
const KM_PER_DEG_LAT = 110.9;
// Not Manila, and no daylight saving, so local days and hours are fixed offsets.
const TZ = "Pacific/Honolulu";
const OFFSET = "-10:00";

const MIN = 60_000;
const localDate = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(ms));
const localHour = (ms: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date(ms)));
function daysAgo(n: number): string {
  const d = new Date(`${localDate(Date.now())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
// n local days ago at hh:mm in the store's time zone.
const at = (n: number, hhmm: string) => Date.parse(`${daysAgo(n)}T${hhmm}:00${OFFSET}`);

type Line = { p: string; qty: number };
type Fixture = {
  label: string;
  store: string; // store key
  customer: string; // customer key
  status: "completed" | "declined" | "cancelled" | "pending" | "accepted";
  created: number;
  done?: number; // when it reached its last status (orders.updated_at); default = created
  lines: Line[];
  fee?: number;
};

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  // Stores straight north of SPOT: A, B and D within 10 km, C at 15 km.
  const STORES = [
    { key: "A", km: 0.5 },
    { key: "B", km: 3 },
    { key: "D", km: 5 },
    { key: "C", km: 15 },
  ];
  const PRICES: Record<string, number> = { a1: 100, a2: 80, a3: 150, a4: 60, a5: 40, b1: 50, c1: 70, d1: 30, d2: 35 };
  const owners: Record<string, { id: string; client: SupabaseClient }> = {};
  const storeId: Record<string, string> = {};
  const productId: Record<string, string> = {};
  for (const s of STORES) {
    owners[s.key] = await makeUser(`vendor-${s.key.toLowerCase()}`, "vendor");
    const store = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: owners[s.key].id,
          name: `Insight Test ${s.key}`,
          country_code: "US",
          timezone: TZ,
          location: `SRID=4326;POINT(${SPOT.lng} ${SPOT.lat + s.km / KM_PER_DEG_LAT})`,
          pickup_address: "1 Test Street",
          offers_pickup: true,
          offers_delivery: true,
          is_open: true,
          daily_capacity: 50,
        })
        .select("id")
        .single(),
      "insert store",
    );
    storeId[s.key] = store.id;
    testStoreIds.push(store.id);
    const keys = Object.keys(PRICES).filter((k) => k[0] === s.key.toLowerCase());
    const rows = must(
      await admin
        .from("products")
        .insert(keys.map((k) => ({ vendor_id: store.id, name: `Dish ${k}`, price: PRICES[k], category: "rice", emoji: "🍛" })))
        .select("id, name"),
      "insert products",
    );
    for (const r of rows) productId[r.name.replace("Dish ", "")] = r.id;
  }

  const customers = { c1: await makeUser("customer1", "customer"), c2: await makeUser("customer2", "customer"), c3: await makeUser("customer3", "customer") };

  // "Today" orders: a minute ago, but never before today's local midnight.
  const startToday = Date.parse(`${daysAgo(0)}T00:00:00${OFFSET}`);
  const nowish = Math.max(startToday + 1000, Date.now() - MIN);
  const nowish2 = Math.max(startToday + 2000, Date.now() - MIN / 2);

  const FIX: Fixture[] = [
    { label: "today", store: "A", customer: "c1", status: "completed", created: nowish, lines: [{ p: "a1", qty: 2 }, { p: "a4", qty: 1 }] },
    { label: "1 day ago lunch", store: "A", customer: "c1", status: "completed", created: at(1, "12:10"), done: at(1, "12:40"), lines: [{ p: "a1", qty: 1 }, { p: "a2", qty: 1 }] },
    { label: "3 days ago lunch", store: "A", customer: "c2", status: "completed", created: at(3, "12:20"), done: at(3, "12:50"), lines: [{ p: "a1", qty: 1 }] },
    { label: "6 days ago dinner, delivery", store: "A", customer: "c2", status: "completed", created: at(6, "18:30"), done: at(6, "19:00"), lines: [{ p: "a2", qty: 3 }], fee: 20 },
    { label: "7 days ago (not in the last 7 days)", store: "A", customer: "c3", status: "completed", created: at(7, "18:40"), done: at(7, "19:05"), lines: [{ p: "a3", qty: 1 }] },
    { label: "29 days ago", store: "A", customer: "c1", status: "completed", created: at(29, "12:05"), done: at(29, "12:30"), lines: [{ p: "a4", qty: 1 }] },
    { label: "31 days ago (too old)", store: "A", customer: "c3", status: "completed", created: at(31, "12:00"), done: at(31, "12:30"), lines: [{ p: "a5", qty: 5 }] },
    { label: "placed before midnight, completed after", store: "A", customer: "c2", status: "completed", created: at(2, "23:50"), done: at(1, "00:20"), lines: [{ p: "a3", qty: 2 }] },
    { label: "declined", store: "A", customer: "c3", status: "declined", created: at(2, "13:00"), lines: [{ p: "a5", qty: 10 }] },
    { label: "cancelled", store: "A", customer: "c3", status: "cancelled", created: at(1, "13:00"), lines: [{ p: "a5", qty: 10 }] },
    { label: "pending today", store: "A", customer: "c1", status: "pending", created: nowish2, lines: [{ p: "a1", qty: 9 }] },
    { label: "accepted today", store: "A", customer: "c3", status: "accepted", created: nowish2 - 1000, lines: [{ p: "a5", qty: 9 }] },
    { label: "B one", store: "B", customer: "c1", status: "completed", created: at(2, "12:00"), done: at(2, "12:30"), lines: [{ p: "b1", qty: 1 }] },
    { label: "B two", store: "B", customer: "c3", status: "completed", created: at(4, "12:00"), done: at(4, "12:30"), lines: [{ p: "b1", qty: 4 }] },
    { label: "D one", store: "D", customer: "c2", status: "completed", created: at(2, "12:00"), done: at(2, "12:30"), lines: [{ p: "d1", qty: 1 }] },
    { label: "D two", store: "D", customer: "c2", status: "completed", created: at(5, "12:00"), done: at(5, "12:30"), lines: [{ p: "d2", qty: 1 }] },
    { label: "C one", store: "C", customer: "c1", status: "completed", created: at(2, "11:00"), done: at(2, "11:30"), lines: [{ p: "c1", qty: 1 }] },
    { label: "C two", store: "C", customer: "c2", status: "completed", created: at(3, "12:00"), done: at(3, "12:30"), lines: [{ p: "c1", qty: 1 }] },
  ];

  // Insert as history (like the seed), one by one so each order keeps its id.
  for (const o of FIX) {
    const subtotal = o.lines.reduce((n, l) => n + PRICES[l.p] * l.qty, 0);
    const fee = o.fee ?? 0;
    const order = must(
      await admin
        .from("orders")
        .insert({
          customer_id: customers[o.customer as keyof typeof customers].id,
          vendor_id: storeId[o.store],
          fulfillment: fee ? "delivery" : "pickup",
          delivery_address: fee ? "2 Test Street" : null,
          subtotal,
          delivery_fee: fee,
          total: subtotal + fee,
          payment_method: "cash",
          status: o.status,
          created_at: new Date(o.created).toISOString(),
          updated_at: new Date(o.done ?? o.created).toISOString(),
        })
        .select("id")
        .single(),
      `insert order ${o.label}`,
    );
    must(
      await admin.from("order_items").insert(
        o.lines.map((l) => ({ order_id: order.id, product_id: productId[l.p], name: `Dish ${l.p}`, price: PRICES[l.p], qty: l.qty })),
      ),
      `insert items ${o.label}`,
    );
  }
  const outsideRes = await owners.A.client.rpc("change_outside_sales", { p_delta: 3 });
  check("setup: 3 sales outside Klows today for store A", outsideRes.data === 3, outsideRes.error?.message ?? outsideRes.data);

  // --- What the numbers should be, worked out here from the same orders ---
  const now = Date.now();
  const inLast30 = (o: Fixture) => o.status === "completed" && o.created >= now - 30 * 24 * 60 * MIN;
  function expectedSales(stores: string[]) {
    const stats = new Map<string, { n: number; q: number; store: string }>();
    for (const o of FIX.filter((x) => inLast30(x) && stores.includes(x.store))) {
      for (const l of o.lines) {
        const s = stats.get(l.p) ?? { n: 0, q: 0, store: o.store };
        s.n++;
        s.q += l.qty;
        stats.set(l.p, s);
      }
    }
    const list = [...stats.entries()].filter(([, s]) => s.n >= 2);
    const order = (a: [string, { n: number; q: number }], b: [string, { n: number; q: number }]) =>
      b[1].n - a[1].n || b[1].q - a[1].q || (productId[a[0]] < productId[b[0]] ? -1 : 1);
    const overall = [...list].sort(order).map(([p]) => p);
    return overall.map((p, i) => {
      const store = stats.get(p)!.store;
      const inStore = list.filter(([, s]) => s.store === store).sort(order).map(([x]) => x);
      return { p, sales_rank: i + 1, store_rank: inStore.indexOf(p) + 1 };
    });
  }
  const keyOf = (id: string) => Object.keys(productId).find((k) => productId[k] === id) ?? id;
  const area = (radius: number) => ({ lat: SPOT.lat, lng: SPOT.lng, radius_m: radius });
  const viewer = customers.c3.client;

  console.log("\nbest_sellers()");
  const best10 = must(await viewer.rpc("best_sellers", area(10_000)), "best_sellers 10 km") as ProductRank[];
  const want10 = expectedSales(["A", "B", "D"]);
  check(
    "within 10 km: completed orders of the last 30 days, 2+ orders each, most orders then most sold first",
    same(best10.map((r) => ({ p: keyOf(r.product_id), sales_rank: r.sales_rank, store_rank: r.store_rank })), want10),
    { got: best10.map((r) => [keyOf(r.product_id), r.sales_rank, r.store_rank]), want: want10 },
  );
  check("the expected order is a1, b1, a2, a3, a4", want10.map((x) => x.p).join(",") === "a1,b1,a2,a3,a4", want10);
  check("declined and cancelled orders don't count (a5 had 2 of them)", !best10.some((r) => keyOf(r.product_id) === "a5"));
  check("a dish in only 1 order isn't a best seller (d1, d2)", !best10.some((r) => ["d1", "d2"].includes(keyOf(r.product_id))));
  check("a store 15 km away is out of range", !best10.some((r) => r.vendor_id === storeId.C));
  const best20 = must(await viewer.rpc("best_sellers", area(20_000)), "best_sellers 20 km") as ProductRank[];
  check("within 20 km the far store's dish is in too", best20.some((r) => keyOf(r.product_id) === "c1"));
  const badges = bestSellerIds(best10);
  check("store A's top 3 get the badge, its 4th (a4) doesn't", badges.has(productId.a1) && badges.has(productId.a2) && badges.has(productId.a3) && !badges.has(productId.a4));

  console.log("\nstore_best_sellers()");
  const storeBest = must(await viewer.rpc("store_best_sellers", { p_vendor_id: storeId.A }), "store_best_sellers") as { product_id: string; store_rank: number }[];
  check("store A: a1, a2, a3 (top 3 only)", same(storeBest.map((r) => [keyOf(r.product_id), r.store_rank]), [["a1", 1], ["a2", 2], ["a3", 3]]), storeBest);
  const storeD = must(await viewer.rpc("store_best_sellers", { p_vendor_id: storeId.D }), "store_best_sellers D") as unknown[];
  check("a store with no dish in 2+ orders: no badges", storeD.length === 0);

  console.log("\npopular_near_you()");
  const pop = must(await viewer.rpc("popular_near_you", area(10_000)), "popular_near_you") as StoreRank[];
  check(
    "A (7 orders) first, then B and D (2 each, B is nearer); the far store C is out of range",
    same(pop.map((r) => [r.vendor_id, r.popular_rank]), [[storeId.A, 1], [storeId.B, 2], [storeId.D, 3]]),
    pop,
  );

  console.log("\nNo raw counts from the public functions");
  const onlyRanks = (rows: object[], keys: string[]) =>
    rows.length > 0 && rows.every((r) => same(Object.keys(r).sort(), [...keys].sort()));
  const consecutive = (ranks: number[]) => same([...ranks].sort((a, b) => a - b), ranks.map((_, i) => i + 1));
  check("best_sellers() returns only ids and ranks", onlyRanks(best10, ["product_id", "vendor_id", "sales_rank", "store_rank"]), Object.keys(best10[0] ?? {}));
  check("best_sellers() ranks are 1, 2, 3, ... (no counts hidden in them)", consecutive(best10.map((r) => r.sales_rank)));
  check("store_best_sellers() returns only ids and ranks", onlyRanks(storeBest, ["product_id", "store_rank"]), Object.keys(storeBest[0] ?? {}));
  check("popular_near_you() returns only ids and ranks", onlyRanks(pop, ["vendor_id", "popular_rank"]), Object.keys(pop[0] ?? {}));
  check("popular_near_you() ranks are 1, 2, 3, ...", consecutive(pop.map((r) => r.popular_rank)));

  console.log("\nfetchNearby() carries the ranks");
  const near = await fetchNearby(viewer, SPOT.lat, SPOT.lng, 10_000);
  check("best sellers and popular stores come with the nearby data", near.bestSellers.length === best10.length && near.popular.length === pop.length);

  console.log("\norder_again()");
  const againRows = async (c: SupabaseClient) => must(await c.rpc("order_again"), "order_again") as PastItem[];
  const againOf = async (c: SupabaseClient) => (await againRows(c)).map((r) => keyOf(r.product_id));
  const c1Again = await againOf(customers.c1.client);
  check(
    "customer 1: own completed food, most recent first (a1, a4 today; a2 yesterday; then b1, c1)",
    same(c1Again.slice(0, 2).sort(), ["a1", "a4"]) && same(c1Again.slice(2), ["a2", "b1", "c1"]),
    c1Again,
  );
  const c3Rows = await againRows(customers.c3.client);
  const c3Again = c3Rows.map((r) => keyOf(r.product_id));
  check("customer 3: b1 (4 days ago), a3 (7 days ago), a5 (31 days ago: no time limit here)", same(c3Again, ["b1", "a3", "a5"]), c3Again);
  check(
    "a5's last order is the completed one 31 days ago, not today's accepted or the declined/cancelled ones",
    Date.parse(c3Rows.find((r) => keyOf(r.product_id) === "a5")?.last_ordered_at ?? "") === at(31, "12:00"),
    c3Rows,
  );
  check("nobody gets another customer's food (customer 3 never ordered a1)", !c3Again.includes("a1"));
  check("a vendor account gets nothing", (await againOf(owners.A.client)).length === 0);

  console.log("\nvendor_insights()");
  const raw = await owners.A.client.rpc("vendor_insights");
  if (raw.error) throw new Error(`vendor_insights: ${raw.error.message}`);
  const ins = parseInsights(raw.data);
  const today = daysAgo(0);
  const doneA = FIX.filter((o) => o.store === "A" && o.status === "completed");
  const dayOf = (o: Fixture) => localDate(o.done ?? o.created);
  const totalOf = (o: Fixture) => o.lines.reduce((n, l) => n + PRICES[l.p] * l.qty, 0) + (o.fee ?? 0);
  const within = (days: number) => doneA.filter((o) => dayOf(o) > daysAgo(days));
  const tot = (list: Fixture[]) => ({ orders: list.length, sales: list.reduce((n, o) => n + totalOf(o), 0) });

  check("time zone and today are the store's (Pacific/Honolulu)", ins.timezone === TZ && ins.today === today, [ins.timezone, ins.today]);
  for (const days of [1, 7, 30] as const) {
    const want = tot(within(days));
    const got = totalFor(ins, days);
    check(`${days === 1 ? "today" : `last ${days} days`}: ${want.orders} orders, ₱${want.sales}`, got.orders === want.orders && got.sales === want.sales, { got, want });
  }
  check("today = only the completed order (pending, accepted not counted)", totalFor(ins, 1).orders === 1);
  check("last 7 days leaves out the order 7 days ago; last 30 keeps it", totalFor(ins, 7).orders === 5 && totalFor(ins, 30).orders === 7, ins.totals);
  check("sales include the delivery fee (₱240 + ₱20)", within(30).some((o) => o.fee) && totalFor(ins, 30).sales === tot(within(30)).sales);

  const wantDays = Array.from({ length: 14 }, (_, i) => {
    const d = daysAgo(13 - i);
    return { date: d, ...tot(doneA.filter((o) => dayOf(o) === d)) };
  });
  check("orders per day: 14 days, oldest first, today last, empty days = 0", same(ins.per_day, wantDays), { got: ins.per_day, want: wantDays });
  check(
    "an order placed before midnight counts on the day it was completed",
    ins.per_day.find((d) => d.date === daysAgo(1))?.orders === 2 && ins.per_day.find((d) => d.date === daysAgo(2))?.orders === 0,
    ins.per_day,
  );

  const items = new Map<string, { name: string; qty: number; orders: number; sales: number }>();
  for (const o of within(30)) {
    for (const l of o.lines) {
      const it = items.get(l.p) ?? { name: `Dish ${l.p}`, qty: 0, orders: 0, sales: 0 };
      it.qty += l.qty;
      it.orders++;
      it.sales += PRICES[l.p] * l.qty;
      items.set(l.p, it);
    }
  }
  const wantTop = [...items.values()].sort((a, b) => b.qty - a.qty || b.sales - a.sales || a.name.localeCompare(b.name)).slice(0, 5);
  check("top items: most sold first, with orders and item sales (no delivery fee)", same(ins.top_items, wantTop), { got: ins.top_items, want: wantTop });
  check("top items leave out the 31-day-old order's a5", !ins.top_items.some((t) => t.name === "Dish a5"));

  const hours = new Map<number, number>();
  for (const o of within(30)) hours.set(localHour(o.created), (hours.get(localHour(o.created)) ?? 0) + 1);
  const wantHours = [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([hour, orders]) => ({ hour, orders }));
  check("busiest hours: by the local hour the order was placed (23 for the late one)", same(ins.hours, wantHours), { got: ins.hours, want: wantHours });
  check("the late order counts at 11 PM", ins.hours.some((h) => h.hour === 23));

  const byCustomer = new Map<string, number>();
  for (const o of within(30)) byCustomer.set(o.customer, (byCustomer.get(o.customer) ?? 0) + 1);
  const wantRepeat = [...byCustomer.values()].filter((n) => n >= 2).length;
  check(
    `repeat customers: ${wantRepeat} of ${byCustomer.size}`,
    ins.customers === byCustomer.size && ins.repeat_customers === wantRepeat,
    [ins.customers, ins.repeat_customers],
  );
  check("Sold outside Klows today comes back as its own number (3)", ins.outside_today === 3);
  check("no customer names or ids in the result", !JSON.stringify(raw.data).includes(customers.c1.id) && !JSON.stringify(raw.data).includes("Test customer"));

  console.log("\nvendor_insights() is only for your own store");
  const insB = parseInsights(must(await owners.B.client.rpc("vendor_insights"), "insights B"));
  check("vendor B sees B's numbers only (2 orders, 2 customers, 1 item)", totalFor(insB, 30).orders === 2 && insB.customers === 2 && insB.top_items.length === 1 && insB.outside_today === 0, insB);
  const asCustomer = await customers.c1.client.rpc("vendor_insights");
  check("a customer gets STORE_NOT_FOUND", asCustomer.error?.message === "STORE_NOT_FOUND", asCustomer.error?.message);

  console.log("\nLogged-out users get nothing");
  const anon = createClient(url!, publishableKey!, noSession);
  const calls: [string, Record<string, unknown>][] = [
    ["best_sellers", area(10_000)],
    ["store_best_sellers", { p_vendor_id: storeId.A }],
    ["popular_near_you", area(10_000)],
    ["order_again", {}],
    ["vendor_insights", {}],
  ];
  for (const [fn, args] of calls) {
    const r = await anon.rpc(fn, args);
    check(`${fn}() refuses a logged-out call`, !!r.error, r.data);
  }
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
        check("cleanup: the test stores, their food and orders are gone", count === 0, count);
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });

