// Browse filters test (Step 9). Run with: npm run test:browse
//
// Part 1 (unit): the filter rules in src/lib/browse-filters.ts (URL in and out, the active
//   filter count, budget, open now, delivery, sorting, the next bigger distance, the
//   "over your budget" note, and (Step 11) Top rated and 4 stars and up), together with
//   the search in src/lib/search.ts.
// Part 2 (database): nearby_vendors() with each distance (1, 3, 5, 10 km), through the same
//   fetchNearby() the app uses, then the budget rules on that real data. Uses ONLY its own
//   throwaway users and stores (@klows-browsetest.test), placed around a point in the
//   ocean far from every demo store, so no seeded vendor is ever in range. Everything it
//   creates is deleted at the end, even when a check fails or the run stops early.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  DEFAULT_FILTERS,
  activeFilterCount,
  applyFilters,
  budgetLabel,
  checkCustomBudget,
  filtersToParams,
  nextRadius,
  overBudgetText,
  parseFilters,
  resultsLine,
  type BrowseFilters,
} from "../src/lib/browse-filters.ts";
import { searchNearby } from "../src/lib/search.ts";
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

const DOMAIN = "@klows-browsetest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-browsetest.")) throw new Error("Unsafe test domain");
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

const names = (list: { name: string }[]) => list.map((x) => x.name).join(",");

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

function product(id: string, vendorId: string, price: number, over: Partial<Product> = {}): Product {
  return {
    id,
    vendor_id: vendorId,
    name: id,
    description: null,
    price,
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

const f = (over: Partial<BrowseFilters> = {}): BrowseFilters => ({ ...DEFAULT_FILTERS, ...over });

function unitTests() {
  console.log("\nURL in and out");
  const p = (qs: string) => parseFilters(new URLSearchParams(qs));
  check("no params = the defaults (nearest, 10 km, any budget, off, off)", JSON.stringify(p("")) === JSON.stringify(DEFAULT_FILTERS));
  check(
    "all params are read",
    JSON.stringify(p("sort=price&km=3&max=200&open=1&del=1")) ===
      JSON.stringify({ sort: "price", km: 3, max: 200, open: true, delivery: true, serve: true, stars4: false }),
    p("sort=price&km=3&max=200&open=1&del=1"),
  );
  check("Home's /browse?open=1 link still works", p("open=1").open === true);
  check("an unknown sort falls back to Nearest", p("sort=stars").sort === "nearest");
  check("20 km is a distance choice", p("km=20").km === 20);
  check("a distance that isn't 1, 3, 5, 10 or 20 falls back to 10 km", p("km=7").km === 10 && p("km=abc").km === 10 && p("km=50").km === 10);
  check(
    "a bad budget means any budget (0, negative, decimals, words, too big)",
    ["0", "-5", "12.5", "lots", "100000", ""].every((m) => p(`max=${m}`).max === null),
  );
  check("a custom budget like 150 is kept", p("max=150").max === 150);
  const all = f({ sort: "price", km: 1, max: 300, open: true, delivery: true });
  check("filters survive a round trip through the URL", JSON.stringify(p(new URLSearchParams(clean(filtersToParams(all))).toString())) === JSON.stringify(all));
  check("default filters add nothing to the URL", Object.values(filtersToParams(DEFAULT_FILTERS)).every((v) => v === null));

  console.log("\nFilters button count");
  check("defaults = 0", activeFilterCount(DEFAULT_FILTERS) === 0);
  check("every changed setting counts once (5)", activeFilterCount(all) === 5);
  check("budget only = 1", activeFilterCount(f({ max: 100 })) === 1);
  check("choosing 10 km again (the default) doesn't count", activeFilterCount(f({ km: 10 })) === 0);

  console.log("\nCustom budget field");
  check("150 is fine", JSON.stringify(checkCustomBudget(" 150 ")) === JSON.stringify({ value: 150 }));
  check("₱1,500 is fine", JSON.stringify(checkCustomBudget("₱1,500")) === JSON.stringify({ value: 1500 }));
  check("empty asks for an amount", "error" in checkCustomBudget("  "));
  check("decimals and words are refused", "error" in checkCustomBudget("99.5") && "error" in checkCustomBudget("abc"));
  check("0 and too big are refused", "error" in checkCustomBudget("0") && "error" in checkCustomBudget("100000"));

  console.log("\nTexts");
  check("budget label: Spend up to ₱200", budgetLabel(200) === "Spend up to ₱200", budgetLabel(200));
  check("results line: 5 vendors within 3 km", resultsLine(5, { km: 3, max: null }) === "5 vendors within 3 km");
  check("results line: 1 vendor (singular)", resultsLine(1, { km: 1, max: null }) === "1 vendor within 1 km");
  check(
    "results line with a budget: … · Spend up to ₱200",
    resultsLine(2, { km: 10, max: 200 }) === "2 vendors within 10 km · Spend up to ₱200",
    resultsLine(2, { km: 10, max: 200 }),
  );
  check(
    "next bigger distance: 1 → 3 → 5 → 10 → 20 → none",
    nextRadius(1) === 3 && nextRadius(3) === 5 && nextRadius(5) === 10 && nextRadius(10) === 20 && nextRadius(20) === null,
  );
  check("over budget: ₱250 with ₱200 = ₱50 over your ₱200 budget", overBudgetText(250, 200) === "₱50 over your ₱200 budget", overBudgetText(250, 200));
  check("over budget with centavos: ₱200.50", overBudgetText(200.5, 200) === "₱0.50 over your ₱200 budget", overBudgetText(200.5, 200));
  check("exactly on budget, under budget, or no budget: no note", overBudgetText(200, 200) === null && overBudgetText(150, 200) === null && overBudgetText(999, null) === null);

  console.log("\nBudget, open now, delivery");
  const vendors = [
    vendor("near", { distance_m: 300 }),
    vendor("mid", { distance_m: 1200, offers_delivery: true }),
    vendor("far", { distance_m: 4000, min_order: 300 }),
    vendor("shut", { distance_m: 2000, is_open: false }),
    vendor("full", { distance_m: 2500, full_today: true, offers_delivery: true }),
    vendor("pricey", { distance_m: 500 }),
  ];
  const products = [
    product("near-rice", "near", 150),
    product("near-tea", "near", 40, { category: "drinks" }),
    product("mid-rice", "mid", 100),
    product("mid-cake", "mid", 450, { category: "cakes" }),
    product("far-rice", "far", 80),
    product("shut-rice", "shut", 60),
    product("full-rice", "full", 90),
    product("pricey-tray", "pricey", 900, { category: "trays" }),
    product("pricey-sold-out", "pricey", 50, { is_available: false }),
  ];
  const run = (filters: BrowseFilters, q = "", cat: string | null = null) =>
    applyFilters(searchNearby(vendors, products, { q, cat, openOnly: false }), products, filters, cat);

  const none = run(f());
  check("no filters: every vendor, in the database's order", names(none.vendors) === names(vendors), names(none.vendors));
  check("no filters: all food", none.products.length === products.length);

  const b100 = run(f({ max: 100 }));
  check("₱100: food at or under ₱100 only (₱100 itself is in)", b100.products.every((x) => x.price <= 100) && b100.products.some((x) => x.price === 100), names(b100.products));
  check("₱100: a ₱150 dish and a ₱450 cake are hidden", !b100.products.some((x) => x.id === "near-rice" || x.id === "mid-cake"));
  check("₱100: a store with something in budget stays (near has ₱40 tea)", b100.vendors.some((v) => v.id === "near"));
  check("₱100: a store whose minimum order (₱300) is above the budget is hidden", !b100.vendors.some((v) => v.id === "far"));
  check("₱100: a store with nothing in budget is hidden", !b100.vendors.some((v) => v.id === "pricey"));
  check("₱100: an unavailable cheap item doesn't keep a store in", !b100.vendors.some((v) => v.id === "pricey"));
  check("₱100: food from hidden stores is hidden too", !b100.products.some((x) => x.vendor_id === "far"));

  const rice100 = run(f({ max: 100 }), "", "rice");
  check("₱100 + Rice: near is hidden (its rice is ₱150; the cheap tea isn't rice)", !rice100.vendors.some((v) => v.id === "near"), names(rice100.vendors));
  check("₱100 + Rice: mid stays (₱100 rice)", rice100.vendors.some((v) => v.id === "mid"));

  const open = run(f({ open: true }));
  check("Open now hides closed and full stores", !open.vendors.some((v) => v.id === "shut" || v.id === "full"), names(open.vendors));
  check("Open now hides their food too", !open.products.some((x) => x.vendor_id === "shut" || x.vendor_id === "full"));

  const del = run(f({ delivery: true }));
  check("Offers delivery keeps only stores that deliver", names(del.vendors) === "mid,full", names(del.vendors));

  const both = run(f({ delivery: true, open: true, max: 100 }));
  check("filters combine (delivery + open + ₱100 = mid only)", names(both.vendors) === "mid", names(both.vendors));

  console.log("\nSorting");
  const near = run(f());
  check("Nearest keeps the database order (nearest first)", names(near.vendors) === names(vendors));
  const cheap = run(f({ sort: "price" }));
  check("Lowest price: food cheapest first", cheap.products.every((x, i, a) => i === 0 || a[i - 1].price <= x.price), cheap.products.map((x) => x.price));
  check(
    "Lowest price: stores by their cheapest available item (near ₱40, shut ₱60, far ₱80, full ₱90, mid ₱100, pricey ₱900)",
    names(cheap.vendors) === "near,shut,far,full,mid,pricey",
    names(cheap.vendors),
  );
  const tie = applyFilters(
    { vendors: [vendor("a", { distance_m: 100 }), vendor("b", { distance_m: 200 })], products: [] },
    [product("a1", "a", 50), product("b1", "b", 50)],
    f({ sort: "price" }),
  );
  check("Lowest price: same price stays nearest first", names(tie.vendors) === "a,b");
  const cheap100 = run(f({ sort: "price", max: 100 }));
  check("Lowest price with a budget only counts food within the budget", names(cheap100.vendors) === "near,shut,full,mid", names(cheap100.vendors));

  // Step 11: Top rated and 4 stars and up.
  console.log("\nTop rated and 4 stars and up");
  const rated = [
    vendor("newbie", { distance_m: 100, rating_avg: 5, rating_count: 2 }),
    vendor("ok", { distance_m: 200, rating_avg: 3.9, rating_count: 40 }),
    vendor("none", { distance_m: 300 }),
    vendor("star", { distance_m: 400, rating_avg: 4.8, rating_count: 3 }),
    vendor("star-many", { distance_m: 500, rating_avg: 4.8, rating_count: 30 }),
    vendor("four", { distance_m: 600, rating_avg: 4, rating_count: 5 }),
  ];
  const ratedMenu = rated.map((v) => product(`${v.id}-food`, v.id, 100));
  const runRated = (filters: BrowseFilters) => applyFilters({ vendors: rated, products: ratedMenu }, ratedMenu, filters);
  check("stars=4 in the URL turns on 4 stars and up", p("stars=4").stars4 && !p("stars=5").stars4 && !p("").stars4);
  check(
    "4 stars and up goes into the URL as stars=4 and counts as a filter",
    filtersToParams(f({ stars4: true })).stars === "4" && activeFilterCount(f({ stars4: true })) === 1,
  );
  check("sort=rating is Top rated", p("sort=rating").sort === "rating" && filtersToParams(f({ sort: "rating" })).sort === "rating");
  const top = runRated(f({ sort: "rating" }));
  check(
    "Top rated: highest average first, more reviews first on a tie, New stores last (nearest first)",
    names(top.vendors) === "star-many,star,four,ok,newbie,none",
    names(top.vendors),
  );
  check(
    "Top rated: food follows its store's order",
    top.products.map((x) => x.vendor_id).join(",") === names(top.vendors),
    top.products.map((x) => x.vendor_id),
  );
  const good = runRated(f({ stars4: true }));
  check("4 stars and up: only rated stores at 4.0 or more, still nearest first", names(good.vendors) === "star,star-many,four", names(good.vendors));
  check("4 stars and up: a New store with 5.0 from 2 reviews is left out", !good.vendors.some((v) => v.id === "newbie"));
  check("4 stars and up: their food only", good.products.every((x) => ["star", "star-many", "four"].includes(x.vendor_id)));

  // Step 12: Most popular (ranks from popular_near_you() and best_sellers()).
  console.log("\nMost popular");
  check("sort=popular is Most popular", p("sort=popular").sort === "popular" && filtersToParams(f({ sort: "popular" })).sort === "popular");
  const ranks = {
    stores: new Map([["far", 1], ["mid", 2]]),
    products: new Map([["mid-cake", 1], ["far-rice", 2], ["near-tea", 3]]),
  };
  const pop = applyFilters(
    searchNearby(vendors, products, { q: "", cat: null, openOnly: false }),
    products,
    f({ sort: "popular" }),
    null,
    undefined,
    ranks,
  );
  check(
    "Most popular: ranked stores first (far, mid), then the rest nearest first",
    names(pop.vendors) === "far,mid,near,shut,full,pricey",
    names(pop.vendors),
  );
  check(
    "Most popular: ranked food first (mid-cake, far-rice, near-tea), then the rest in their order",
    pop.products.slice(0, 3).map((x) => x.id).join(",") === "mid-cake,far-rice,near-tea" &&
      pop.products.slice(3).map((x) => x.id).join(",") === products.filter((x) => !ranks.products.has(x.id)).map((x) => x.id).join(","),
    pop.products.map((x) => x.id),
  );
  const noRanks = applyFilters({ vendors, products }, products, f({ sort: "popular" }));
  check("Most popular without ranks (they failed to load): nearest first, nothing lost", names(noRanks.vendors) === names(vendors) && noRanks.products.length === products.length);
  const popBudget = applyFilters({ vendors, products }, products, f({ sort: "popular", max: 100 }), null, undefined, ranks);
  check(
    "Most popular still applies the budget (the ₱450 cake and the ₱300-minimum store are hidden; near-tea leads)",
    !popBudget.products.some((x) => x.id === "mid-cake" || x.vendor_id === "far") && popBudget.products[0]?.id === "near-tea",
    popBudget.products.map((x) => x.id),
  );
}

function clean(o: Record<string, string | null>): Record<string, string> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null)) as Record<string, string>;
}

// ---------------------------------------------------------------------------
// Part 2: database tests (throwaway stores only)

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        // FK cascades remove the profile, store, hours and products.
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

async function makeUser(name: string, role: "customer" | "vendor") {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Test ${name}` },
  });
  if (created.error) throw created.error;
  return created.data.user.id;
}

// A point in the Atlantic, far from every demo store (and from test-orders' 0,0 store).
const HOME = { lat: 20, lng: -30 };
const KM_PER_DEG_LAT = 110.7; // near 20° N

// Stores straight north of HOME, well away from the 1/3/5/10/20 km edges (more than the
// 100-200 m between a store's pin and the public point the distances are measured from).
const STORES = [
  { key: "a", km: 0.5, min_order: 0, prices: [60, 150] },
  { key: "b", km: 2, min_order: 0, prices: [250] },
  { key: "c", km: 4, min_order: 300, prices: [80] },
  { key: "d", km: 8, min_order: 0, prices: [100] },
  { key: "e", km: 15, min_order: 0, prices: [50] },
  { key: "f", km: 25, min_order: 0, prices: [70] },
];

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  for (const s of STORES) {
    const owner = await makeUser(`vendor-${s.key}`, "vendor");
    const lat = HOME.lat + s.km / KM_PER_DEG_LAT;
    const store = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: owner,
          name: `Browse Test ${s.key.toUpperCase()}`,
          country_code: "PH",
          timezone: "Asia/Manila",
          location: `SRID=4326;POINT(${HOME.lng} ${lat})`,
          pickup_address: "1 Test Street",
          offers_pickup: true,
          offers_delivery: false,
          min_order: s.min_order,
          is_open: true,
          daily_capacity: 5,
        })
        .select("id")
        .single(),
      "insert store",
    );
    testStoreIds.push(store.id);
    must(
      await admin.from("products").insert(
        s.prices.map((price, i) => ({
          vendor_id: store.id,
          name: `Test dish ${s.key}${i}`,
          price,
          category: "rice",
          emoji: "🍛",
        })),
      ),
      "insert products",
    );
  }

  const customerId = await makeUser("customer", "customer");
  check("test customer created", !!customerId);
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email: `customer${DOMAIN}`, password: PASSWORD });
  if (signIn.error) throw signIn.error;

  console.log("\nnearby_vendors() with each distance");
  const expected: Record<number, string> = {
    1: "Browse Test A",
    3: "Browse Test A,Browse Test B",
    5: "Browse Test A,Browse Test B,Browse Test C",
    10: "Browse Test A,Browse Test B,Browse Test C,Browse Test D",
    20: "Browse Test A,Browse Test B,Browse Test C,Browse Test D,Browse Test E",
  };
  const byKm: Record<number, { vendors: NearbyVendor[]; products: Product[] }> = {};
  for (const km of [1, 3, 5, 10, 20]) {
    const data = await fetchNearby(client, HOME.lat, HOME.lng, km * 1000);
    byKm[km] = data;
    check(`within ${km} km: ${expected[km].split(",").length} stores, nearest first`, names(data.vendors) === expected[km], names(data.vendors));
  }
  check("a store 15 km away shows only with 20 km", !byKm[10].vendors.some((v) => v.name.endsWith(" E")) && byKm[20].vendors.some((v) => v.name.endsWith(" E")));
  check("a store 25 km away is never shown (the largest distance is 20 km)", !byKm[20].vendors.some((v) => v.name.endsWith(" F")));
  check("distances are rounded (no exact location)", byKm[10].vendors.every((v) => v.distance_m % 100 === 0));
  check("no demo store is anywhere near the test point", byKm[10].vendors.every((v) => v.name.startsWith("Browse Test")));
  const defaultRadius = await fetchNearby(client, HOME.lat, HOME.lng);
  check("Home's default is still 10 km", names(defaultRadius.vendors) === expected[10]);
  check("products load only for the stores in range", byKm[3].products.every((p) => byKm[3].vendors.some((v) => v.id === p.vendor_id)) && byKm[3].products.length === 3);

  console.log("\nBudget on real data (10 km)");
  const data = byKm[10];
  const r = applyFilters(searchNearby(data.vendors, data.products, { q: "", cat: null, openOnly: false }), data.products, f({ max: 100 }));
  check("₱100: A (₱60 dish) and D (₱100 dish) stay", names(r.vendors) === "Browse Test A,Browse Test D", names(r.vendors));
  check("₱100: B (only a ₱250 dish) is hidden", !r.vendors.some((v) => v.name.endsWith(" B")));
  check("₱100: C (minimum order ₱300) is hidden", !r.vendors.some((v) => v.name.endsWith(" C")));
  check("₱100: only food at or under ₱100 is shown (₱60, ₱100)", r.products.map((p) => p.price).sort((a, b) => a - b).join(",") === "60,100", r.products.map((p) => p.price));
  const sorted = applyFilters({ vendors: data.vendors, products: data.products }, data.products, f({ sort: "price" }));
  check("Lowest price on real data: A ₱60, C ₱80, D ₱100, B ₱250", names(sorted.vendors) === "Browse Test A,Browse Test C,Browse Test D,Browse Test B", names(sorted.vendors));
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
        check("cleanup: the test stores and their food are gone", count === 0, count);
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
