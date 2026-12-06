// Favorites and delivery area test (Step 16). Run with: npm run test:delivery
//
// Part 1 (unit): the delivery rules (src/lib/delivery.ts: real spot, radius, "Pickup only
//   for your location", distance and map link), the favorites helpers (src/lib/favorites.ts),
//   "Doesn't deliver to you" in the "Can serve" rule, the "Delivers to you" Browse filter,
//   the store form's radius check and the new place_order() messages.
// Part 2 (database): favorites RLS and grants (own rows only, forged customer_id, vendors
//   and logged-out users read nothing, no favorite counts anywhere), my_favorites(),
//   delivers_here in nearby_vendors(), delivery_check(), place_order() with the delivery
//   spot (LOCATION_REQUIRED for no spot or the default location, OUTSIDE_DELIVERY_AREA,
//   pickup needs no spot), the hidden delivery_location (vendor_orders() only after
//   accepting), changing the radius (owner only, 1-10) and create_my_store() with a radius.
//   Uses ONLY its own throwaway users and stores (@klows-deliverytest.test) in the ocean far
//   from every demo store, deleted at the end even when a check fails or the run stops.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { DEFAULT_FILTERS, applyFilters } from "../src/lib/browse-filters.ts";
import {
  deliveryHere,
  isDeliverySpot,
  parseDeliveryKm,
  spotDistanceText,
  spotMapLink,
} from "../src/lib/delivery.ts";
import { favoriteNearby, loadFavoriteIds, setFavoriteWith, toggleId } from "../src/lib/favorites.ts";
import { PLACE_ORDER_CODES, placeOrderMessage } from "../src/lib/orders.ts";
import { canServe, localParts, reasonShort, type Serve } from "../src/lib/serve-time.ts";
import { checkStore } from "../src/lib/vendor-store.ts";
import type { NearbyVendor, Product } from "../src/lib/vendors.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-deliverytest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-deliverytest.")) throw new Error("Unsafe test domain");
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
    offers_delivery: true,
    delivery_fee: 20,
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
    delivers_here: true,
    is_demo: false,
    opens_at: null,
    ...over,
  };
}

function unitTests() {
  console.log("\nDelivery spot");
  check("GPS and a pin are real spots", isDeliverySpot("gps") && isDeliverySpot("pin"));
  check(
    "the default location, nothing or anything else is not",
    !isDeliverySpot("default") && !isDeliverySpot(null) && !isDeliverySpot(undefined) && !isDeliverySpot("GPS"),
  );

  console.log("\nDelivery radius");
  check("1 to 10 whole km are allowed", parseDeliveryKm(1) === 1 && parseDeliveryKm(10) === 10 && parseDeliveryKm("4") === 4);
  check(
    "0, 11, 2.5, negative and text are refused",
    [0, 11, 2.5, -3, "abc", "", null].every((x) => parseDeliveryKm(x) === null),
  );
  const store = {
    name: "A", vendor_type: "", tagline: "", description: "", area: "", city: "", region: "",
    pickup_address: "1 Street", contact_phone: "", offers_pickup: true, offers_delivery: true,
    delivery_fee: "20", min_order: "0", prep_minutes: "30",
  };
  const missing = checkStore(store);
  check("the store form: no radius = 3 km", missing.ok && missing.value.delivery_radius_km === 3);
  const five = checkStore({ ...store, delivery_radius_km: "5" });
  check("the store form: 5 km is saved as 5", five.ok && five.value.delivery_radius_km === 5);
  const tooFar = checkStore({ ...store, delivery_radius_km: 11 });
  check("the store form: 11 km is refused with a message", !tooFar.ok && !!tooFar.errors.delivery_radius_km);

  console.log("\nPickup only for your location");
  check("delivers here", deliveryHere(vendor("a")) === "delivers");
  check("delivers, not here, has pickup: pickup only", deliveryHere(vendor("a", { delivers_here: false })) === "pickup_only");
  check(
    "only delivers, not here",
    deliveryHere(vendor("a", { delivers_here: false, offers_pickup: false })) === "no_delivery_here",
  );
  check("doesn't deliver at all: nothing to say", deliveryHere(vendor("a", { offers_delivery: false, delivers_here: false })) === null);
  check("not known yet: nothing to say", deliveryHere({ offers_pickup: true, offers_delivery: true }) === null);

  console.log("\nVendor's view of the spot");
  check("2.4 km", spotDistanceText(2400) === "2.4 km from your store");
  check("300 m", spotDistanceText(300) === "300 m from your store");
  check("0 m shows 100 m", spotDistanceText(0) === "100 m from your store");
  check("none", spotDistanceText(null) === null);
  check(
    "OpenStreetMap link with the pin",
    spotMapLink(14.39, 120.93) === "https://www.openstreetmap.org/?mlat=14.39000&mlon=120.93000#map=17/14.39000/120.93000",
  );

  console.log("\nCan serve: a store that only delivers");
  const hours = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, opens: "00:00", closes: "23:59" }));
  const noon = new Date("2026-12-02T04:00:00Z"); // 12:00 PM in Manila
  const reason = (s: Serve) => (s.ok ? "ok" : s.reason);
  const out = vendor("d", { delivers_here: false, offers_pickup: false });
  const served = canServe(out, hours, null, "delivery", noon);
  check("delivery outside the area: can't serve, 'Doesn't deliver to you'", reason(served) === "no_delivery_here" && !served.ok && reasonShort(served, null, "Asia/Manila") === "Doesn't deliver to you");
  check("delivery inside the area: can serve", canServe(vendor("d"), hours, null, "delivery", noon).ok);
  check("pickup doesn't care about the area", canServe(vendor("p", { delivers_here: false }), hours, null, "pickup", noon).ok);
  check("unknown area (storefront before the check): can serve", canServe({ ...out, delivers_here: undefined }, hours, null, "delivery", noon).ok);
  check("closed still wins over the area", reason(canServe({ ...out, is_open: false }, hours, null, "delivery", noon)) === "closed");

  console.log("\nBrowse: Delivers to you");
  const list = [vendor("here"), vendor("notHere", { delivers_here: false }), vendor("pickupOnly", { offers_delivery: false, delivers_here: false })];
  const menu: Product[] = list.map((v) => ({
    id: `p-${v.id}`, vendor_id: v.id, name: "x", description: null, price: 50, category: "rice", emoji: "🍛",
    photo_url: null, is_available: true, popular: false, has_options: false, options_blocked: null,
  }));
  const on = applyFilters({ vendors: list, products: menu }, menu, { ...DEFAULT_FILTERS, delivery: true, serve: false });
  check("only stores that deliver to your location", on.vendors.map((v) => v.id).join(",") === "here", on.vendors.map((v) => v.id));
  const off = applyFilters({ vendors: list, products: menu }, menu, { ...DEFAULT_FILTERS, serve: false });
  check("off: every store", off.vendors.length === 3);

  console.log("\nFavorites helpers");
  check("adding puts it first", toggleId(["a", "b"], "c", true).join(",") === "c,a,b");
  check("adding again doesn't repeat it", toggleId(["a", "b"], "b", true).join(",") === "b,a");
  check("removing keeps the others' order", toggleId(["a", "b", "c"], "b", false).join(",") === "a,c");
  const near = [vendor("x"), vendor("y", { is_open: false }), vendor("z"), vendor("notFav")];
  check(
    "Home row: only favorites in range, open first, then newest favorite",
    favoriteNearby(near, ["y", "z", "x", "far"]).map((v) => v.id).join(",") === "z,x,y",
  );

  console.log("\nplace_order messages");
  const ctx = { vendorName: "Ate Test", minOrder: 0, subtotal: 100 };
  check("LOCATION_REQUIRED and OUTSIDE_DELIVERY_AREA are known codes", PLACE_ORDER_CODES.includes("LOCATION_REQUIRED") && PLACE_ORDER_CODES.includes("OUTSIDE_DELIVERY_AREA"));
  check("LOCATION_REQUIRED asks for GPS or a pin", /GPS or a pin/.test(placeOrderMessage("LOCATION_REQUIRED", ctx)));
  check("OUTSIDE_DELIVERY_AREA names the store and offers pickup", /Ate Test doesn't deliver to your location/.test(placeOrderMessage("OUTSIDE_DELIVERY_AREA", ctx)) && /pickup/.test(placeOrderMessage("OUTSIDE_DELIVERY_AREA", ctx)));
}

// ---------------------------------------------------------------------------
// Part 2: database tests (throwaway stores only)

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        // FK cascades remove the profile, store, hours, products, orders and favorites.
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

// A time zone where it is between 9 AM and 3 PM right now, so the test stores can be open
// around "now" without crossing midnight.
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

// In the North Atlantic, far from every demo store and the other suites' test stores.
const HOME = { lat: 10, lng: -45 };
const KM_PER_DEG_LAT = 110.6; // near 10° N
const north = (km: number) => ({ lat: HOME.lat + km / KM_PER_DEG_LAT, lng: HOME.lng });
const INSIDE = north(2.8); // inside 3 km
const OUTSIDE = north(3.3); // outside 3 km, inside 5 km

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const TZ = midDayZone(new Date());
  const local = localParts(new Date(), TZ);
  const hhmm = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
  const opens = hhmm(local.seconds - 2 * 3600);
  const closes = hhmm(local.seconds + 3 * 3600);
  console.log(`\nTest store time zone: ${TZ} (open ${opens}–${closes})`);

  const vendorA = await makeUser("vendora", "vendor");
  const vendorB = await makeUser("vendorb", "vendor");
  const vendorD = await makeUser("vendord", "vendor");
  const customer = await makeUser("customer", "customer");
  const customer2 = await makeUser("customer2", "customer");
  const anon = createClient(url!, publishableKey!, noSession);

  const makeStore = async (owner: TestUser, name: string, extra: Record<string, unknown>, exactPublicPoint = true) => {
    const store = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: owner.id,
          name,
          country_code: "US",
          timezone: TZ,
          location: `SRID=4326;POINT(${HOME.lng} ${HOME.lat})`,
          pickup_address: "1 Test Pier",
          offers_pickup: true,
          offers_delivery: true,
          delivery_fee: 25,
          min_order: 0,
          prep_minutes: 10,
          is_open: true,
          daily_capacity: 50,
          ...extra,
        })
        .select("id")
        .single(),
      `insert ${name}`,
    );
    if (exactPublicPoint) {
      // The checks below measure exact edges (2.8 km inside a 3 km area), so this store's
      // public point is put on its pin. "The store's public point" tests the real offset.
      must(
        await admin.from("vendors").update({ public_location: `SRID=4326;POINT(${HOME.lng} ${HOME.lat})` }).eq("id", store.id).select("id"),
        "public point on the pin",
      );
    }
    must(
      await admin.from("operating_hours").insert({ vendor_id: store.id, day_of_week: local.dow, opens, closes }),
      "insert hours",
    );
    const product = must(
      await admin
        .from("products")
        .insert({ vendor_id: store.id, name: `${name} rice`, price: 80, category: "rice", emoji: "🍛" })
        .select("id")
        .single(),
      "insert product",
    );
    return { id: store.id as string, product: product.id as string };
  };

  // A: pickup + delivery within 3 km. B: delivery only, within 2 km.
  const storeA = await makeStore(vendorA, "Delivery Test A", { delivery_radius_km: 3 });
  const storeB = await makeStore(vendorB, "Delivery Test B", { delivery_radius_km: 2, offers_pickup: false, pickup_address: null });

  // ----- Favorites -----
  console.log("\nFavorites: own rows only");
  check("a customer saves a store", (await setFavoriteWith(customer.client, storeA.id, true)) === null);
  check("saving it again counts as done", (await setFavoriteWith(customer.client, storeA.id, true)) === null);
  check("a second store", (await setFavoriteWith(customer.client, storeB.id, true)) === null);
  check("another customer saves a store", (await setFavoriteWith(customer2.client, storeB.id, true)) === null);

  const mine = await loadFavoriteIds(customer.client);
  check("the customer sees their own two, newest first", mine.join(",") === `${storeB.id},${storeA.id}`, mine);
  const raw = must(await customer.client.from("favorites").select("customer_id, vendor_id"), "select favorites");
  check("no one else's rows come back", raw.every((r) => r.customer_id === customer.id) && raw.length === 2, raw);

  const forged = await customer.client.from("favorites").insert({ customer_id: customer2.id, vendor_id: storeA.id });
  check("a forged customer_id is refused", forged.error !== null);
  const forgedCount = must(
    await admin.from("favorites").select("vendor_id").eq("customer_id", customer2.id).eq("vendor_id", storeA.id),
    "check forged",
  );
  check("…and nothing was saved for the other customer", forgedCount.length === 0);

  const otherDelete = await customer.client.from("favorites").delete().eq("customer_id", customer2.id).select("vendor_id");
  const stillThere = must(await admin.from("favorites").select("vendor_id").eq("customer_id", customer2.id), "check other");
  check("a customer can't remove another customer's favorite", (otherDelete.data ?? []).length === 0 && stillThere.length === 1);

  const vendorRead = await vendorB.client.from("favorites").select("customer_id, vendor_id");
  check("the store's owner can't read who saved their store", !vendorRead.error && (vendorRead.data ?? []).length === 0, vendorRead.error?.message);
  const vendorAdd = await vendorA.client.from("favorites").insert({ vendor_id: storeB.id });
  check("a vendor account can't save favorites", vendorAdd.error !== null);
  const anonRead = await anon.from("favorites").select("vendor_id");
  check("logged out: no favorites", anonRead.error !== null || (anonRead.data ?? []).length === 0);
  const anonFavs = await anon.rpc("my_favorites", { lat: HOME.lat, lng: HOME.lng });
  check("logged out: my_favorites() refused", anonFavs.error !== null);

  console.log("\nmy_favorites()");
  const favs = must(await customer.client.rpc("my_favorites", { lat: INSIDE.lat, lng: INSIDE.lng }), "my_favorites") as NearbyVendor[];
  check("returns the customer's stores, newest first", favs.map((v) => v.id).join(",") === `${storeB.id},${storeA.id}`);
  const a = favs.find((v) => v.id === storeA.id);
  check("with distance, radius and delivers_here", !!a && a.delivery_radius_km === 3 && a.delivers_here === true && Math.abs(a.distance_m - 2800) <= 100, a);
  const favs2 = must(await customer2.client.rpc("my_favorites", { lat: HOME.lat, lng: HOME.lng }), "my_favorites 2") as NearbyVendor[];
  check("another customer gets only their own", favs2.map((v) => v.id).join(",") === storeB.id);
  const vendorFavs = must(await vendorB.client.rpc("my_favorites", { lat: HOME.lat, lng: HOME.lng }), "vendor my_favorites") as NearbyVendor[];
  check("a vendor gets none (not their store's fans)", vendorFavs.length === 0);

  console.log("\nFavorite counts stay private");
  const near = must(await customer.client.rpc("nearby_vendors", { lat: HOME.lat, lng: HOME.lng, radius_m: 5000 }), "nearby") as Record<string, unknown>[];
  const one = must(await customer.client.rpc("get_vendor", { p_vendor_id: storeB.id }), "get_vendor") as Record<string, unknown>[];
  const myStore = must(await vendorB.client.rpc("get_my_vendor"), "get_my_vendor") as Record<string, unknown>[];
  const keys = [near[0], one[0], myStore[0], favs[0] as unknown as Record<string, unknown>].flatMap((r) => Object.keys(r ?? {}));
  check("no function returns anything about favorites", keys.length > 0 && !keys.some((k) => /fav|saved|heart|like/i.test(k)), keys.filter((k) => /fav/i.test(k)));

  // ----- Delivery area -----
  console.log("\nnearby_vendors(): delivers_here");
  const at = async (spot: { lat: number; lng: number }) =>
    (must(await customer.client.rpc("nearby_vendors", { lat: spot.lat, lng: spot.lng, radius_m: 10000 }), "nearby") as NearbyVendor[]).filter(
      (v) => v.id === storeA.id || v.id === storeB.id,
    );
  const inside = await at(INSIDE);
  const insideA = inside.find((v) => v.id === storeA.id);
  const insideB = inside.find((v) => v.id === storeB.id);
  check("2.8 km from a 3 km store: delivers here", insideA?.delivers_here === true && insideA?.delivery_radius_km === 3, insideA);
  check("2.8 km from a 2 km store: doesn't", insideB?.delivers_here === false && insideB?.delivery_radius_km === 2, insideB);
  const outsideA = (await at(OUTSIDE)).find((v) => v.id === storeA.id);
  check("3.3 km from a 3 km store: doesn't", outsideA?.delivers_here === false, outsideA);

  console.log("\ndelivery_check()");
  const dc = async (id: string, spot: { lat: number; lng: number }) =>
    customer.client.rpc("delivery_check", { p_vendor_id: id, lat: spot.lat, lng: spot.lng });
  check("inside: true", (await dc(storeA.id, INSIDE)).data === true);
  check("outside: false", (await dc(storeA.id, OUTSIDE)).data === false);
  check("unknown store: null", (await dc(crypto.randomUUID(), INSIDE)).data === null);
  check("logged out: refused", (await anon.rpc("delivery_check", { p_vendor_id: storeA.id, lat: INSIDE.lat, lng: INSIDE.lng })).error !== null);

  console.log("\nget_vendor() / get_my_vendor()");
  const gv = must(await customer.client.rpc("get_vendor", { p_vendor_id: storeA.id }), "get_vendor") as Record<string, unknown>[];
  check("get_vendor() has the radius", gv[0]?.delivery_radius_km === 3);
  const gm = must(await vendorA.client.rpc("get_my_vendor"), "get_my_vendor") as Record<string, unknown>[];
  check("get_my_vendor() has the radius", gm[0]?.delivery_radius_km === 3);

  console.log("\nplace_order(): the delivery spot");
  const order = (extra: Record<string, unknown>, store = storeA) =>
    customer.client.rpc("place_order", {
      p_vendor_id: store.id,
      p_fulfillment: "delivery",
      p_items: [{ product_id: store.product, qty: 1 }],
      p_delivery_address: "2 Test Buoy",
      ...extra,
    });
  const code = (r: { error: { message: string } | null }) => r.error?.message ?? "OK";
  // Step 20: orders that aren't needed as "waiting" are cancelled by the customer right away
  // (the saved spot stays), so this customer never has more than 2 waiting (TOO_MANY_PENDING).
  const cancelNow = async (r: { data: unknown; error: { message: string } | null }) => {
    if (r.error) return;
    const c = await customer.client.rpc("update_order_status", { p_order_id: Number(r.data), p_new_status: "cancelled", p_reason: null });
    if (c.error) throw new Error(`cancel order: ${c.error.message}`);
  };
  check("no spot: LOCATION_REQUIRED", code(await order({})) === "LOCATION_REQUIRED");
  check(
    "the default location: LOCATION_REQUIRED",
    code(await order({ p_delivery_lat: INSIDE.lat, p_delivery_lng: INSIDE.lng, p_delivery_source: "default" })) === "LOCATION_REQUIRED",
  );
  check(
    "a spot with no source: LOCATION_REQUIRED",
    code(await order({ p_delivery_lat: INSIDE.lat, p_delivery_lng: INSIDE.lng })) === "LOCATION_REQUIRED",
  );
  check(
    "a source with no spot: LOCATION_REQUIRED",
    code(await order({ p_delivery_lat: INSIDE.lat, p_delivery_source: "gps" })) === "LOCATION_REQUIRED",
  );
  check(
    "an impossible spot: LOCATION_REQUIRED",
    code(await order({ p_delivery_lat: 95, p_delivery_lng: INSIDE.lng, p_delivery_source: "pin" })) === "LOCATION_REQUIRED",
  );
  check(
    "outside the area: OUTSIDE_DELIVERY_AREA",
    code(await order({ p_delivery_lat: OUTSIDE.lat, p_delivery_lng: OUTSIDE.lng, p_delivery_source: "gps" })) === "OUTSIDE_DELIVERY_AREA",
  );
  check(
    "a delivery-only store outside its 2 km: OUTSIDE_DELIVERY_AREA",
    code(await order({ p_delivery_lat: INSIDE.lat, p_delivery_lng: INSIDE.lng, p_delivery_source: "pin" }, storeB)) === "OUTSIDE_DELIVERY_AREA",
  );
  const viaPin = await order({ p_delivery_lat: INSIDE.lat, p_delivery_lng: INSIDE.lng, p_delivery_source: "pin" });
  check("inside with a pin: placed", !viaPin.error, viaPin.error?.message);
  const viaGps = await order({ p_delivery_lat: INSIDE.lat, p_delivery_lng: INSIDE.lng, p_delivery_source: "gps" });
  check("inside with GPS: placed", !viaGps.error, viaGps.error?.message);
  await cancelNow(viaGps);
  const pickup = await customer.client.rpc("place_order", {
    p_vendor_id: storeA.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: storeA.product, qty: 1 }],
    p_delivery_lat: OUTSIDE.lat,
    p_delivery_lng: OUTSIDE.lng,
    p_delivery_source: "default",
  });
  check("pickup needs no spot (and ignores one sent)", !pickup.error, pickup.error?.message);
  await cancelNow(pickup);
  const pickupPlain = await customer.client.rpc("place_order", {
    p_vendor_id: storeA.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: storeA.product, qty: 1 }],
  });
  check("pickup with nothing about a spot: placed", !pickupPlain.error, pickupPlain.error?.message);
  await cancelNow(pickupPlain);

  const saved = must(
    await admin.from("orders").select("id, delivery_location").in("id", [viaPin.data, pickup.data]),
    "read saved spots",
  ) as { id: number; delivery_location: unknown }[];
  check(
    "the delivery order saves the spot; the pickup order saves none",
    saved.find((o) => o.id === viaPin.data)?.delivery_location != null && saved.find((o) => o.id === pickup.data)?.delivery_location == null,
    saved,
  );

  console.log("\nThe spot is hidden until the vendor accepts");
  const direct = await customer.client.from("orders").select("delivery_location").eq("id", viaPin.data);
  check("the customer can't select the column", direct.error !== null);
  const directVendor = await vendorA.client.from("orders").select("delivery_location").eq("id", viaPin.data);
  check("the vendor can't select the column", directVendor.error !== null);
  const before = must(await vendorA.client.rpc("vendor_orders", { p_order_id: viaPin.data }), "vendor_orders") as Record<string, unknown>[];
  check(
    "vendor_orders() before accepting: no spot, no distance",
    before[0]?.delivery_lat === null && before[0]?.delivery_lng === null && before[0]?.delivery_distance_m === null,
    before[0],
  );
  must(
    await vendorA.client.rpc("update_order_status", { p_order_id: viaPin.data, p_new_status: "accepted" }),
    "accept",
  );
  const after = must(await vendorA.client.rpc("vendor_orders", { p_order_id: viaPin.data }), "vendor_orders") as Record<string, unknown>[];
  check(
    "after accepting: the spot and its distance (about 2.8 km)",
    Math.abs(Number(after[0]?.delivery_lat) - INSIDE.lat) < 1e-6 &&
      Math.abs(Number(after[0]?.delivery_lng) - INSIDE.lng) < 1e-6 &&
      Math.abs(Number(after[0]?.delivery_distance_m) - 2800) <= 100,
    after[0],
  );
  const pickupRow = must(await vendorA.client.rpc("vendor_orders", { p_order_id: pickup.data }), "vendor_orders pickup") as Record<string, unknown>[];
  check("a pickup order has no spot", pickupRow[0]?.delivery_lat === null);
  const otherVendor = must(await vendorB.client.rpc("vendor_orders", { p_order_id: viaPin.data }), "other vendor") as unknown[];
  check("another vendor gets nothing", otherVendor.length === 0);

  console.log("\nChanging the radius");
  const upd = (who: TestUser, km: number) =>
    who.client.from("vendors").update({ delivery_radius_km: km }).eq("id", storeA.id).select("id");
  const to5 = await upd(vendorA, 5);
  check("the owner sets 5 km", !to5.error && (to5.data ?? []).length === 1, to5.error?.message);
  check("now 3.3 km away is inside", (await dc(storeA.id, OUTSIDE)).data === true);
  const placedFar = await order({ p_delivery_lat: OUTSIDE.lat, p_delivery_lng: OUTSIDE.lng, p_delivery_source: "pin" });
  check("…and place_order() agrees", !placedFar.error, placedFar.error?.message);
  await cancelNow(placedFar);
  check("11 km is refused", (await upd(vendorA, 11)).error !== null);
  check("0 km is refused", (await upd(vendorA, 0)).error !== null);
  const byOther = await upd(vendorB, 1);
  check("another vendor can't change it", (byOther.data ?? []).length === 0);
  const now = must(await admin.from("vendors").select("delivery_radius_km").eq("id", storeA.id).single(), "read radius");
  check("…it is still 5", now.delivery_radius_km === 5);
  must(await admin.from("vendors").update({ offers_delivery: false }).eq("id", storeA.id), "turn off delivery");
  check("delivery off: delivers nowhere", (await dc(storeA.id, INSIDE)).data === false);

  console.log("\ncreate_my_store() with a radius");
  const newStore = (km: unknown) => ({
    name: "Delivery Test D", offers_pickup: true, offers_delivery: true, pickup_address: "3 Test Pier",
    delivery_fee: 10, min_order: 0, prep_minutes: 20, daily_capacity: 10,
    lat: HOME.lat, lng: HOME.lng, timezone: TZ, country_code: "US",
    ...(km === undefined ? {} : { delivery_radius_km: km }),
  });
  const hours = [{ day_of_week: 1, opens: "09:00", closes: "17:00" }];
  check("11 km: INVALID_STORE", code(await vendorD.client.rpc("create_my_store", { p_store: newStore(11), p_hours: hours })) === "INVALID_STORE");
  check("2.5 km: INVALID_STORE", code(await vendorD.client.rpc("create_my_store", { p_store: newStore(2.5), p_hours: hours })) === "INVALID_STORE");
  const made = await vendorD.client.rpc("create_my_store", { p_store: newStore(7), p_hours: hours });
  check("7 km: created", !made.error, made.error?.message);
  const dStore = must(await vendorD.client.rpc("get_my_vendor"), "get_my_vendor D") as Record<string, unknown>[];
  check("…and saved as 7", dStore[0]?.delivery_radius_km === 7);
  const vendorE = await makeUser("vendore", "vendor");
  const noKm = await vendorE.client.rpc("create_my_store", { p_store: { ...newStore(undefined), name: "Delivery Test E" }, p_hours: hours });
  check("no radius sent (older app): 3 km", !noKm.error && (must(await vendorE.client.rpc("get_my_vendor"), "get_my_vendor E") as Record<string, unknown>[])[0]?.delivery_radius_km === 3, noKm.error?.message);

  await publicPointTests(makeStore, customer, anon, dc, order, code);
}

// A geography point as Supabase returns it (hex EWKB) -> [lat, lng].
function ewkbPoint(hex: string): [number, number] {
  const b = Buffer.from(hex, "hex");
  const le = b[0] === 1;
  const type = le ? b.readUInt32LE(1) : b.readUInt32BE(1);
  const at = type & 0x20000000 ? 9 : 5;
  return [le ? b.readDoubleLE(at + 8) : b.readDoubleBE(at + 8), le ? b.readDoubleLE(at) : b.readDoubleBE(at)];
}
function metersBetween([lat1, lng1]: [number, number], [lat2, lng2]: [number, number]): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

// The store's public point (vendors.public_location): the pin moved 100-200 m, used for
// everything customers can ask (map spot, distance, radius, delivery checks, place_order()),
// so the exact pin can't be found by searching. Vendors keep the exact pin. And is_demo:
// only the secret key sets it.
async function publicPointTests(
  makeStore: (owner: TestUser, name: string, extra: Record<string, unknown>, exactPublicPoint?: boolean) => Promise<{ id: string; product: string }>,
  customer: TestUser,
  anon: SupabaseClient,
  dc: (id: string, spot: { lat: number; lng: number }) => PromiseLike<{ data: unknown }>,
  order: (extra: Record<string, unknown>, store?: { id: string; product: string }) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  code: (r: { error: { message: string } | null }) => string,
) {
  console.log("\nThe store's public point");
  const vendorF = await makeUser("vendorf", "vendor");
  const storeF = await makeStore(vendorF, "Delivery Test F", { delivery_radius_km: 3 }, false);
  const points = async () => {
    const row = must(await admin.from("vendors").select("location, public_location").eq("id", storeF.id).single(), "read points") as {
      location: string;
      public_location: string;
    };
    return { pin: ewkbPoint(row.location), pub: ewkbPoint(row.public_location) };
  };
  const first = await points();
  const gap = metersBetween(first.pin, first.pub);
  check("a new store's public point is 100-200 m from its pin", gap >= 99 && gap <= 201, gap);

  const fromPin = async (radius_m: number) =>
    (must(await customer.client.rpc("nearby_vendors", { lat: first.pin[0], lng: first.pin[1], radius_m }), "nearby from the pin") as NearbyVendor[]).find(
      (v) => v.id === storeF.id,
    );
  const f300 = await fromPin(300);
  check("standing on the pin, the distance is 100 or 200 m (from the public point), never 0", f300?.distance_m === 100 || f300?.distance_m === 200, f300?.distance_m);
  check("a 50 m search around the exact pin doesn't find the store", (await fromPin(50)) === undefined);
  check(
    "the map spot is the public point rounded to 3 decimals",
    f300?.approx_lat === Math.round(first.pub[0] * 1000) / 1000 && f300?.approx_lng === Math.round(first.pub[1] * 1000) / 1000,
    { got: [f300?.approx_lat, f300?.approx_lng], pub: first.pub },
  );

  console.log("\nNobody but the database reads or writes it");
  check("a customer can't select it", (await customer.client.from("vendors").select("public_location").eq("id", storeF.id)).error !== null);
  check("the owner can't select it", (await vendorF.client.from("vendors").select("public_location").eq("id", storeF.id)).error !== null);
  check("logged out can't select it", (await anon.from("vendors").select("public_location").eq("id", storeF.id)).error !== null);
  const write = await vendorF.client.from("vendors").update({ public_location: `SRID=4326;POINT(${first.pin[1]} ${first.pin[0]})` }).eq("id", storeF.id).select("id");
  check("the owner can't set it", write.error !== null);
  check("…it didn't change", metersBetween((await points()).pub, first.pub) < 0.01);

  console.log("\nDelivery uses the public point");
  // Put the public point exactly 1 km north of the pin, so the edges are known.
  const KM = 110.6;
  const pubNorth = { lat: first.pin[0] + 1 / KM, lng: first.pin[1] };
  must(
    await admin.from("vendors").update({ public_location: `SRID=4326;POINT(${pubNorth.lng} ${pubNorth.lat})` }).eq("id", storeF.id).select("id"),
    "move the public point",
  );
  const far = { lat: first.pin[0] + 3.8 / KM, lng: first.pin[1] }; // 3.8 km from the pin, 2.8 km from the public point
  const near = { lat: first.pin[0] - 2.5 / KM, lng: first.pin[1] }; // 2.5 km from the pin, 3.5 km from the public point
  check("delivery_check(): 2.8 km from the public point (3.8 from the pin) is inside", (await dc(storeF.id, far)).data === true);
  check("delivery_check(): 3.5 km from the public point (2.5 from the pin) is outside", (await dc(storeF.id, near)).data === false);
  const nearOrder = await order({ p_delivery_lat: near.lat, p_delivery_lng: near.lng, p_delivery_source: "gps" }, storeF);
  check("place_order() agrees: OUTSIDE_DELIVERY_AREA", code(nearOrder) === "OUTSIDE_DELIVERY_AREA", nearOrder.error?.message);
  const farOrder = await order({ p_delivery_lat: far.lat, p_delivery_lng: far.lng, p_delivery_source: "pin" }, storeF);
  check("…and places the one inside", !farOrder.error, farOrder.error?.message);
  must(await vendorF.client.rpc("update_order_status", { p_order_id: farOrder.data, p_new_status: "accepted" }), "accept F");
  const fRow = must(await vendorF.client.rpc("vendor_orders", { p_order_id: farOrder.data }), "vendor_orders F") as Record<string, unknown>[];
  check("the vendor's distance is from the exact pin (about 3.8 km)", Math.abs(Number(fRow[0]?.delivery_distance_m) - 3800) <= 100, fRow[0]?.delivery_distance_m);
  const mine = must(await vendorF.client.rpc("get_my_vendor"), "get_my_vendor F") as Record<string, unknown>[];
  check(
    "the vendor still sees the exact pin",
    Math.abs(Number(mine[0]?.lat) - first.pin[0]) < 1e-9 && Math.abs(Number(mine[0]?.lng) - first.pin[1]) < 1e-9,
    mine[0],
  );

  console.log("\nMoving the pin picks a new public point");
  const moved = { lat: first.pin[0] + 0.5 / KM, lng: first.pin[1] };
  const move = await vendorF.client
    .from("vendors")
    .update({ location: `SRID=4326;POINT(${moved.lng} ${moved.lat})` })
    .eq("id", storeF.id)
    .select("id");
  check("the owner moves the pin", !move.error && (move.data ?? []).length === 1, move.error?.message);
  const after = await points();
  const newGap = metersBetween(after.pin, after.pub);
  check("the new public point is 100-200 m from the new pin", newGap >= 99 && newGap <= 201, newGap);
  check("…not the old one", metersBetween(after.pub, [pubNorth.lat, pubNorth.lng]) > 1);
  const radiusOnly = await vendorF.client.from("vendors").update({ delivery_radius_km: 4 }).eq("id", storeF.id).select("id");
  check("changing anything else keeps the public point", !radiusOnly.error && metersBetween((await points()).pub, after.pub) < 0.01, radiusOnly.error?.message);

  console.log("\nDemo stores (is_demo)");
  const vendorG = await makeUser("vendorg", "vendor");
  const own = await vendorG.client
    .from("vendors")
    .insert({
      owner_id: vendorG.id,
      name: "Delivery Test G",
      country_code: "US",
      timezone: "America/New_York",
      location: `SRID=4326;POINT(${first.pin[1]} ${first.pin[0]})`,
      is_demo: true,
    })
    .select("id")
    .single();
  check("a vendor's own insert works", !own.error, own.error?.message);
  const gRow = own.data
    ? (must(await admin.from("vendors").select("is_demo").eq("id", own.data.id).single(), "read G") as { is_demo: boolean })
    : null;
  check("…but is_demo: true sent by a user is saved as false", gRow?.is_demo === false, gRow);
  const flip = await vendorF.client.from("vendors").update({ is_demo: true }).eq("id", storeF.id).select("id");
  check("the owner can't make their store a demo store", flip.error !== null);
  const gvF = must(await customer.client.rpc("get_vendor", { p_vendor_id: storeF.id }), "get_vendor F") as Record<string, unknown>[];
  check("get_vendor() says is_demo false for a user's store", gvF[0]?.is_demo === false, gvF[0]);
  must(await admin.from("vendors").update({ is_demo: true }).eq("id", storeF.id).select("id"), "mark F as demo");
  const gvF2 = must(await customer.client.rpc("get_vendor", { p_vendor_id: storeF.id }), "get_vendor F again") as Record<string, unknown>[];
  check("a store marked by the secret key: get_vendor() says is_demo true", gvF2[0]?.is_demo === true, gvF2[0]);
  const listed = must(
    await customer.client.rpc("nearby_vendors", { lat: moved.lat, lng: moved.lng, radius_m: 1000 }),
    "nearby F",
  ) as NearbyVendor[];
  check("…and so does nearby_vendors()", listed.find((v) => v.id === storeF.id)?.is_demo === true);
}

// ---------------------------------------------------------------------------

async function main() {
  console.log("Favorites and delivery area tests (Step 16)");
  unitTests();
  try {
    await databaseTests();
  } catch (err) {
    failed++;
    console.log("  FAIL  database tests stopped:", err instanceof Error ? err.message : err);
  } finally {
    try {
      await deleteTestUsers();
      const left = must(await admin.from("vendors").select("id").like("name", "Delivery Test%"), "check cleanup");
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
