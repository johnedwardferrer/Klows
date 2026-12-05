// Vendor onboarding and account test (Step 13). Run with: npm run test:onboarding
//
// Part 1 (unit): the place rules (src/lib/place.ts: "Philippines · Manila time", country and
//   time zone lists, phone defaults), the "Set up your store" checks (checkNewStore in
//   src/lib/vendor-store.ts) and the account checks (src/lib/account.ts).
// Part 2 (database): create_my_store() (success, the exact pin, hours, "Taking orders" off,
//   one store per account, customers and logged-out callers refused, every bad input
//   refused with no half-made store left, a forged owner_id ignored); nearby_vendors()
//   leaving out a store with no products; moving the pin (own store only); profile
//   editing (own row only, role locked); password change (wrong current password refused,
//   new one works, old one doesn't, this session stays logged in).
//   Uses ONLY its own throwaway users and stores (@klows-onboardtest.test), placed around a
//   point in the South Atlantic far from every demo store and every other test. Everything
//   is deleted at the end, even when a check fails or the run stops early.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { checkAccount, checkPasswordChange, passwordMessage } from "../src/lib/account.ts";
import { changePasswordWith, passwordCheckClient, saveProfile } from "../src/lib/account-server.ts";
import {
  DEFAULT_COUNTRY,
  DEFAULT_TIMEZONE,
  countryName,
  countryOptions,
  countryTimeZones,
  isCountryOption,
  isTimeZoneOption,
  phoneDefaults,
  placeLine,
  timeZoneLabel,
  timeZoneOptions,
} from "../src/lib/place.ts";
import { STARTER_HOURS, checkNewStore, storeSetupMessage } from "../src/lib/vendor-store.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-onboardtest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-onboardtest.")) throw new Error("Unsafe test domain");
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

// ---------------------------------------------------------------------------
// Part 1: unit tests

const GOOD_STORE = {
  name: "Onboard Test Kitchen",
  vendor_type: "Home kitchen",
  tagline: "",
  description: "Test food",
  area: "Test Area",
  city: "Test City",
  region: "",
  pickup_address: "1 Test Street",
  contact_phone: "0917 000 0000",
  offers_pickup: true,
  offers_delivery: true,
  delivery_fee: "25",
  min_order: "100",
  prep_minutes: "20",
  daily_capacity: 12,
  lat: -30.5,
  lng: -20.25,
  timezone: "Asia/Manila",
  country_code: "PH",
  hours: STARTER_HOURS,
};

function unitTests() {
  console.log("Place: country and time zone");
  check('Asia/Manila -> "Manila time"', timeZoneLabel("Asia/Manila") === "Manila time");
  check('America/Argentina/Buenos_Aires -> "Buenos Aires time"', timeZoneLabel("America/Argentina/Buenos_Aires") === "Buenos Aires time");
  check('PH + Asia/Manila -> "Philippines · Manila time"', placeLine("PH", "Asia/Manila") === "Philippines · Manila time", placeLine("PH", "Asia/Manila"));
  check("the defaults are Asia/Manila and PH", DEFAULT_TIMEZONE === "Asia/Manila" && DEFAULT_COUNTRY === "PH");
  const countries = countryOptions();
  check("the country list has PH, US, JP, NG", ["PH", "US", "JP", "NG"].every((c) => countries.some((x) => x.code === c)), countries.length);
  check("the country list leaves out EU, UN, ZZ", !countries.some((c) => ["EU", "UN", "ZZ"].includes(c.code)));
  check("the country list is A–Z by name", countries.every((c, i) => i === 0 || countries[i - 1].name.localeCompare(c.name) <= 0));
  check("countryName(PH) = Philippines", countryName("PH") === "Philippines");
  check("isCountryOption: PH yes, ph / P / EU no", isCountryOption("PH") && !isCountryOption("ph") && !isCountryOption("P") && !isCountryOption("EU"));
  check("the time zone list has Asia/Manila", timeZoneOptions().includes("Asia/Manila"));
  check("isTimeZoneOption: Asia/Tokyo yes, Mars/Base no", isTimeZoneOption("Asia/Tokyo") && !isTimeZoneOption("Mars/Base"));
  check("countryTimeZones: PH uses Asia/Manila, US doesn't", countryTimeZones("PH")?.includes("Asia/Manila") === true && countryTimeZones("US")?.includes("Asia/Manila") === false, countryTimeZones("PH"));
  const pd = (tz: string | undefined, langs: string[]) => {
    const p = phoneDefaults(tz, langs);
    return `${p.timezone} ${p.country_code}`;
  };
  check("phone in Tokyo with ja-JP -> Asia/Tokyo, JP", pd("Asia/Tokyo", ["ja-JP"]) === "Asia/Tokyo JP", pd("Asia/Tokyo", ["ja-JP"]));
  check("phone with an unknown zone -> Asia/Manila, Philippines", pd("Mars/Base", ["en-US"]) === "Asia/Manila PH");
  check("English (US) on a phone set to Asia/Manila -> Philippines", pd("Asia/Manila", ["en-US", "en"]) === "Asia/Manila PH", pd("Asia/Manila", ["en-US", "en"]));
  check("English (US) on a phone in New York -> United States", pd("America/New_York", ["en-US"]) === "America/New_York US", pd("America/New_York", ["en-US"]));
  check("English (US) on a phone in Tokyo -> Philippines (no match)", pd("Asia/Tokyo", ["en-US"]) === "Asia/Tokyo PH");
  check("no time zone at all -> Asia/Manila, Philippines", pd(undefined, ["en-US"]) === "Asia/Manila PH");
  check("a language with no region (fil, en) -> Philippines", pd("Asia/Manila", ["fil", "en"]) === "Asia/Manila PH");
  check("the first language whose country matches wins (en-US, en-GB in London) -> GB", pd("Europe/London", ["en-US", "en-GB"]) === "Europe/London GB");
  check("fil-PH in Manila -> Philippines", pd("Asia/Manila", ["fil-PH"]) === "Asia/Manila PH");
  check("a region that isn't a country (en-419, en-XX) -> Philippines", pd("Asia/Manila", ["en-419"]) === "Asia/Manila PH" && pd("Asia/Manila", ["en-XX"]) === "Asia/Manila PH");
  check("a broken language tag -> Philippines", pd("Asia/Manila", ["!!"]) === "Asia/Manila PH");

  console.log("\nSet up your store: checkNewStore()");
  const ok = checkNewStore(GOOD_STORE);
  check("a full form passes", ok.ok, !ok.ok && ok.errors);
  if (ok.ok) {
    check("numbers come back as numbers (fee 25, min 100, prep 20, capacity 12)", ok.value.delivery_fee === 25 && ok.value.min_order === 100 && ok.value.prep_minutes === 20 && ok.value.daily_capacity === 12);
    check("empty optional fields become null", ok.value.tagline === null && ok.value.region === null);
    check("the hours come back (6 days)", ok.value.hours.length === 6);
  }
  const bad = (patch: Record<string, unknown>) => {
    const r = checkNewStore({ ...GOOD_STORE, ...patch });
    return r.ok ? {} : r.errors;
  };
  check("no map pin -> location error", !!bad({ lat: null, lng: null }).location);
  check("a pin outside the world -> location error", !!bad({ lat: 91 }).location && !!bad({ lng: -181 }).location && !!bad({ lat: Number.NaN }).location);
  check("a bad time zone -> place error", !!bad({ timezone: "not a zone!" }).place && !!bad({ timezone: "" }).place);
  check("a lowercase country -> place error", !!bad({ country_code: "ph" }).place);
  check("no hours -> hours error", !!bad({ hours: [] }).hours);
  check("overlapping hours -> hours error", !!bad({ hours: [{ day_of_week: 1, opens: "08:00", closes: "12:00" }, { day_of_week: 1, opens: "11:00", closes: "14:00" }] }).hours);
  check("orders per day 0 or 1000 -> error", !!bad({ daily_capacity: 0 }).daily_capacity && !!bad({ daily_capacity: 1000 }).daily_capacity);
  check("no name -> name error", !!bad({ name: "  " }).name);
  check("pickup with no address -> pickup_address error", !!bad({ pickup_address: "" }).pickup_address);
  check("neither pickup nor delivery -> error", !!bad({ offers_pickup: false, offers_delivery: false }).offers_delivery);
  check("delivery only needs no pickup address", checkNewStore({ ...GOOD_STORE, offers_pickup: false, pickup_address: "" }).ok);
  for (const code of ["NOT_VENDOR", "STORE_EXISTS", "INVALID_LOCATION", "INVALID_TIMEZONE", "INVALID_COUNTRY", "HOURS_REQUIRED", "OVERLAPPING_HOURS"]) {
    check(`storeSetupMessage(${code}) has its own message`, storeSetupMessage(code) !== storeSetupMessage(undefined));
  }

  console.log("\nAccount checks");
  const acc = checkAccount({ full_name: "  Juan Dela Cruz ", phone: " ", address: " 12 Rizal St " });
  check("trims, and an empty phone becomes null", acc.ok && acc.value.full_name === "Juan Dela Cruz" && acc.value.phone === null && acc.value.address === "12 Rizal St", acc);
  const accBad = checkAccount({ full_name: "", phone: "1".repeat(31), address: "a".repeat(201) });
  check("no name, long phone, long address -> 3 errors", !accBad.ok && !!accBad.errors.full_name && !!accBad.errors.phone && !!accBad.errors.address);
  check("any phone format is fine (+1 555-0100, 0917…)", checkAccount({ full_name: "A", phone: "+1 555-0100", address: "" }).ok && checkAccount({ full_name: "A", phone: "0917 123 4567", address: "" }).ok);
  const pw = (current: string, next: string, confirm: string) => {
    const r = checkPasswordChange({ current, next, confirm });
    return r.ok ? "ok" : Object.keys(r.errors).join(",");
  };
  check("a good change passes", pw("old-pass", "new-pass-1", "new-pass-1") === "ok");
  check("no current password", pw("", "new-pass-1", "new-pass-1") === "current");
  check("new password under 6 characters", pw("old-pass", "12345", "12345") === "next");
  check("new password over 72 characters", pw("old-pass", "x".repeat(73), "x".repeat(73)) === "next");
  check("new = current is refused", pw("same-pass", "same-pass", "same-pass") === "next");
  check("the two new passwords must match", pw("old-pass", "new-pass-1", "new-pass-2") === "confirm");
  check("spaces count (not trimmed)", pw("old-pass", " abcde", " abcde") === "ok");
  check("a wrong current password has a clear message", passwordMessage("invalid_credentials") === "Your current password is wrong.");
}

// ---------------------------------------------------------------------------
// Part 2: database tests (throwaway users and stores only)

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
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: created.data.user.id, email, client };
}

// A point in the South Atlantic, far from every demo store and the other tests' points.
const HOME = { lat: -30, lng: -20 };
const KM_PER_DEG_LAT = 110.9;

// The app sends this shape (checkNewStore's value minus the hours).
function storeFor(patch: Record<string, unknown> = {}) {
  const checked = checkNewStore(GOOD_STORE);
  if (!checked.ok) throw new Error("GOOD_STORE should pass");
  const store: Record<string, unknown> = { ...checked.value };
  delete store.hours;
  return { ...store, lat: HOME.lat + 1 / KM_PER_DEG_LAT, lng: HOME.lng, ...patch };
}

async function createStore(client: SupabaseClient, store: Record<string, unknown>, hours: unknown = STARTER_HOURS) {
  return client.rpc("create_my_store", { p_store: store, p_hours: hours });
}

async function myStore(client: SupabaseClient) {
  const { data, error } = await client.rpc("get_my_vendor");
  if (error) throw error;
  return (data as Record<string, unknown>[])[0] ?? null;
}

async function nearbyIds(client: SupabaseClient, lat: number, lng: number, radius = 5000): Promise<string[]> {
  const { data, error } = await client.rpc("nearby_vendors", { lat, lng, radius_m: radius });
  if (error) throw error;
  return ((data ?? []) as { id: string }[]).map((v) => v.id);
}

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const vendorA = await makeUser("vendor-a", "vendor");
  const vendorB = await makeUser("vendor-b", "vendor");
  const customer = await makeUser("customer", "customer");
  const anon = createClient(url!, publishableKey!, noSession);

  console.log("\ncreate_my_store()");
  check("a new vendor account has no store yet", (await myStore(vendorA.client)) === null);
  const created = await createStore(vendorA.client, storeFor());
  check("the vendor creates a store (returns its id)", !created.error && typeof created.data === "string", created.error);
  const storeA = String(created.data);
  testStoreIds.push(storeA);
  const a = await myStore(vendorA.client);
  check("get_my_vendor() now returns it", a?.id === storeA);
  check("the owner is the caller", a?.owner_id === vendorA.id);
  check(
    "the exact pin is saved",
    Math.abs(Number(a?.lat) - (HOME.lat + 1 / KM_PER_DEG_LAT)) < 1e-6 && Math.abs(Number(a?.lng) - HOME.lng) < 1e-6,
    [a?.lat, a?.lng],
  );
  check("time zone and country are saved", a?.timezone === "Asia/Manila" && a?.country_code === "PH");
  check('"Taking orders" starts off', a?.is_open === false);
  check(
    "the details are saved (name, pickup address, fee 25, min 100, prep 20, 12 per day)",
    a?.name === "Onboard Test Kitchen" &&
      a?.pickup_address === "1 Test Street" &&
      Number(a?.delivery_fee) === 25 &&
      Number(a?.min_order) === 100 &&
      a?.prep_minutes === 20 &&
      a?.daily_capacity === 12,
    a,
  );
  const { data: hoursA } = await vendorA.client.from("operating_hours").select("day_of_week").eq("vendor_id", storeA);
  check("the hours are saved (Mon–Sat)", hoursA?.length === 6 && !hoursA.some((h) => h.day_of_week === 0), hoursA);

  const again = await createStore(vendorA.client, storeFor({ name: "Second store" }));
  check("a second store for the same account -> STORE_EXISTS", again.error?.message === "STORE_EXISTS", again.error?.message);
  const asCustomer = await createStore(customer.client, storeFor());
  check("a customer can't create a store -> NOT_VENDOR", asCustomer.error?.message === "NOT_VENDOR", asCustomer.error?.message);
  const asAnon = await createStore(anon, storeFor());
  check("logged out is refused", !!asAnon.error, asAnon.error?.message);

  console.log("\nnearby_vendors() and a store with no products");
  check("the new store (no products) is NOT shown to a nearby customer", !(await nearbyIds(customer.client, HOME.lat, HOME.lng)).includes(storeA));
  const { data: direct } = await customer.client.rpc("get_vendor", { p_vendor_id: storeA });
  check("its storefront link still works (get_vendor)", (direct as unknown[] | null)?.length === 1);
  const product = await vendorA.client
    .from("products")
    .insert({ vendor_id: storeA, name: "Test adobo", price: 120, category: "rice", emoji: "🍛" })
    .select("id")
    .single();
  check("the vendor adds a product", !product.error, product.error?.message);
  check("now a customer 1 km away sees the store", (await nearbyIds(customer.client, HOME.lat, HOME.lng)).includes(storeA));
  check("a customer 20 km away (5 km radius) doesn't", !(await nearbyIds(customer.client, HOME.lat - 20 / KM_PER_DEG_LAT, HOME.lng)).includes(storeA));

  console.log("\nBad input is refused, with no half-made store");
  const cases: [string, Record<string, unknown>, unknown, string][] = [
    ["an unknown time zone", { timezone: "Mars/Olympus" }, STARTER_HOURS, "INVALID_TIMEZONE"],
    ["a lowercase country", { country_code: "ph" }, STARTER_HOURS, "INVALID_COUNTRY"],
    ["latitude 91", { lat: 91 }, STARTER_HOURS, "INVALID_LOCATION"],
    ["a text latitude", { lat: "north" }, STARTER_HOURS, "INVALID_LOCATION"],
    ["no pin", { lat: null, lng: null }, STARTER_HOURS, "INVALID_LOCATION"],
    ["no name", { name: "  " }, STARTER_HOURS, "INVALID_STORE"],
    ["a 61-character name", { name: "x".repeat(61) }, STARTER_HOURS, "INVALID_STORE"],
    ["neither pickup nor delivery", { offers_pickup: false, offers_delivery: false }, STARTER_HOURS, "INVALID_STORE"],
    ["pickup with no address", { pickup_address: null }, STARTER_HOURS, "INVALID_STORE"],
    ["orders per day 0", { daily_capacity: 0 }, STARTER_HOURS, "INVALID_STORE"],
    ["a negative delivery fee", { delivery_fee: -1 }, STARTER_HOURS, "INVALID_STORE"],
    ["a fee with 3 decimals", { delivery_fee: 1.234 }, STARTER_HOURS, "INVALID_STORE"],
    ["a 301-character description", { description: "d".repeat(301) }, STARTER_HOURS, "INVALID_STORE"],
    ["no hours", {}, [], "HOURS_REQUIRED"],
    ["opens after it closes", {}, [{ day_of_week: 1, opens: "17:00", closes: "09:00" }], "INVALID_HOURS"],
    ["overlapping hours", {}, [{ day_of_week: 1, opens: "08:00", closes: "12:00" }, { day_of_week: 1, opens: "11:00", closes: "14:00" }], "OVERLAPPING_HOURS"],
  ];
  for (const [label, patch, hours, code] of cases) {
    const r = await createStore(vendorB.client, storeFor(patch), hours);
    check(`${label} -> ${code}`, r.error?.message === code, r.error?.message ?? "created");
    if (!r.error) testStoreIds.push(String(r.data));
  }
  check("after all that, vendor B still has no store (bad hours rolled the store back)", (await myStore(vendorB.client)) === null);

  const forged = await createStore(vendorB.client, { ...storeFor({ name: "Forged" }), owner_id: vendorA.id });
  check("an owner_id sent in is ignored (the store is vendor B's)", !forged.error, forged.error?.message);
  if (!forged.error) testStoreIds.push(String(forged.data));
  const b = await myStore(vendorB.client);
  check("… vendor B owns it, vendor A still has only their own", b?.owner_id === vendorB.id && b?.name === "Forged" && (await myStore(vendorA.client))?.id === storeA);

  console.log("\nMoving the pin (Store tab)");
  const moved = await vendorB.client
    .from("vendors")
    .update({ location: `SRID=4326;POINT(${HOME.lng + 0.01} ${HOME.lat - 0.01})`, timezone: "Asia/Tokyo", country_code: "JP" })
    .eq("owner_id", vendorB.id)
    .select("id");
  check("the owner moves their pin and changes time zone and country", !moved.error && moved.data?.length === 1, moved.error?.message);
  const b2 = await myStore(vendorB.client);
  check("… saved", Math.abs(Number(b2?.lat) - (HOME.lat - 0.01)) < 1e-6 && Math.abs(Number(b2?.lng) - (HOME.lng + 0.01)) < 1e-6 && b2?.timezone === "Asia/Tokyo" && b2?.country_code === "JP", b2);
  const hijack = await vendorB.client
    .from("vendors")
    .update({ location: `SRID=4326;POINT(0 0)` })
    .eq("id", storeA)
    .select("id");
  check("another vendor can't move it (0 rows)", !hijack.error && hijack.data?.length === 0, hijack.error?.message);
  const a2 = await myStore(vendorA.client);
  check("… store A's pin is unchanged", Math.abs(Number(a2?.lat) - (HOME.lat + 1 / KM_PER_DEG_LAT)) < 1e-6);
  const badZone = await vendorB.client.from("vendors").update({ timezone: "Mars/Olympus" }).eq("owner_id", vendorB.id);
  check("an unknown time zone is refused by the database (23514)", badZone.error?.code === "23514", badZone.error);

  console.log("\nProfile editing");
  const saved = await saveProfile(vendorA.client, vendorA.id, { full_name: " New Name ", phone: "+1 555 0100", address: "9 Test Road" });
  check("saveProfile saves your own details", saved.ok, saved);
  const { data: profA } = await vendorA.client.from("profiles").select("full_name, phone, address, role").eq("id", vendorA.id).single();
  check("… trimmed and stored as entered", profA?.full_name === "New Name" && profA?.phone === "+1 555 0100" && profA?.address === "9 Test Road", profA);
  const other = await saveProfile(vendorA.client, customer.id, { full_name: "Hacked", phone: "", address: "" });
  check("someone else's profile can't be changed", !other.ok, other);
  const { data: profC } = await admin.from("profiles").select("full_name").eq("id", customer.id).single();
  check("… the customer's name is unchanged", profC?.full_name === "Test customer", profC);
  const role = await customer.client.from("profiles").update({ role: "vendor" }).eq("id", customer.id);
  check("the role can't be changed", !!role.error, role.error);
  const badSave = await saveProfile(vendorA.client, vendorA.id, { full_name: "", phone: "", address: "" });
  check("an empty name is refused", !badSave.ok && !!badSave.errors?.full_name);

  console.log("\nPassword change");
  // Step 20: like the app, the current password is checked with the secret key (no CAPTCHA).
  const makeCheck = () => passwordCheckClient(url!, secretKey!);
  const wrong = await changePasswordWith(customer.client, makeCheck, { current: "wrong-password", next: "brand-new-1", confirm: "brand-new-1" });
  check("a wrong current password is refused", !wrong.ok && !!wrong.errors?.current, wrong);
  const newPassword = `New-${crypto.randomUUID()}`;
  const changed = await changePasswordWith(customer.client, makeCheck, { current: PASSWORD, next: newPassword, confirm: newPassword });
  check("the right current password changes it", changed.ok, changed);
  const withNew = await testSignIn(createClient(url!, publishableKey!, noSession), { email: customer.email, password: newPassword });
  check("the new password logs in", !withNew.error, withNew.error?.message);
  const withOld = await testSignIn(createClient(url!, publishableKey!, noSession), { email: customer.email, password: PASSWORD });
  check("the old password doesn't", !!withOld.error);
  const stillIn = await customer.client.auth.getUser();
  const refreshed = await customer.client.auth.refreshSession();
  check("this session stays logged in (and can refresh)", !stillIn.error && !refreshed.error, refreshed.error?.message);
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
