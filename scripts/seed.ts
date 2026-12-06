// Demo data loader. Run with: npm run seed
// Resets and reloads the demo accounts from seed/klows-seed.json. Safe to run again.
// Step 11: also creates past completed orders over the last 30 days (never today, so the
// daily order limits are untouched) with reviews and vendor replies, spread over all seeded
// customers. The same orders come back on every run (fixed random seed; dates count back
// from today). Step 12 reuses them.
// Step 19: a product with a "photo" gets that file from seed/photos/, uploaded to its vendor's
// own product-photos folder. Every photo needs credits (seed/photos/credits.json and a row in
// CREDITS.md; the app shows them at /credits).
//
// Cleanup is limited to the exact login emails listed in the seed file (all @klows.test).
// Deleting those auth users removes their profile, store, hours, products and orders through
// the existing foreign-key cascades; their product-photos/<user id>/ files are removed first.
// No other user or row is touched.
//
// Uses SUPABASE_SECRET_KEY (admin API, bypasses RLS) — scripts only, never app code.

import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { PRIVACY_VERSION } from "../src/lib/privacy.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const password = process.env.SEED_PASSWORD;

if (!url || !secretKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
if (!password || password.length < 8) {
  console.error("Set SEED_PASSWORD in .env.local (at least 8 characters). All demo accounts use it.");
  process.exit(1);
}

const DEMO_DOMAIN = "@klows.test";
const BUCKET = "product-photos";
// The seed file has no region/country/time zone; every seed vendor is in Cavite. `city` is
// in the file for the stores outside Imus (missing = Imus).
const SEED_PLACE = { city: "Imus", region: "Cavite", country_code: "PH", timezone: "Asia/Manila" };
// UTC offset of SEED_PLACE.timezone (Manila has no daylight saving), for past order times.
const SEED_UTC_OFFSET = "+08:00";
// The first two customers are the demo logins; the others place most of the past orders.
const DEMO_CUSTOMERS = 2;

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

// ---------------------------------------------------------------------------
// Seed file
// ---------------------------------------------------------------------------

type SeedCustomer = { login_email: string; full_name: string; phone: string; address: string };
type SeedHours = { day_of_week: number; opens: string; closes: string };
type SeedVendor = {
  key: string;
  login_email: string;
  name: string;
  vendor_type: string;
  tagline: string;
  description: string;
  area: string;
  city?: string; // missing = Imus (SEED_PLACE.city)
  lat: number;
  lng: number;
  pickup_address: string;
  contact_phone: string;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  delivery_radius_km?: number; // Step 16: how far a delivering store delivers (default 3)
  min_order: number;
  prep_minutes: number;
  is_open: boolean;
  daily_capacity: number;
  operating_hours: SeedHours[];
};
// Step 10b: option groups (size, sugar level, add-ons) on some products.
type SeedOptionGroup = {
  name: string;
  kind: "one" | "many";
  required: boolean;
  max_choices?: number;
  options: { name: string; extra_price: number; is_available?: boolean }[];
};
type SeedProduct = {
  vendor_key: string;
  name: string;
  description: string;
  price: number;
  category: string;
  emoji: string;
  is_available: boolean;
  popular: boolean;
  options?: SeedOptionGroup[];
  photo?: string; // Step 19: a file in seed/photos/
};
// Step 17: the admin account. Its role is set here with the secret key, never at sign-up.
type SeedAdmin = { login_email: string; full_name: string };
type SeedFile = {
  default_location: { label: string; lat: number; lng: number };
  admins?: SeedAdmin[];
  customers: SeedCustomer[];
  vendors: SeedVendor[];
  products: SeedProduct[];
};

const seedPath = new URL("../seed/klows-seed.json", import.meta.url);
const seed = JSON.parse(readFileSync(seedPath, "utf8")) as SeedFile;

// Step 19: product photos and their credits (the same credits.json feeds the /credits page).
type PhotoCredit = { file: string; title: string; author: string; license: string };
const photosDir = new URL("../seed/photos/", import.meta.url);
const photoCredits = JSON.parse(readFileSync(new URL("credits.json", photosDir), "utf8")) as PhotoCredit[];
const creditsMd = readFileSync(new URL("CREDITS.md", photosDir), "utf8");

function photoProblems(product: SeedProduct): string[] {
  const file = product.photo;
  if (file === undefined) return [];
  if (!/^[a-z0-9][a-z0-9-]*\.jpg$/.test(file)) return [`photo "${file}" of "${product.name}" must be a lowercase .jpg name`];
  const problems: string[] = [];
  if (!existsSync(new URL(file, photosDir))) problems.push(`photo "${file}" of "${product.name}" is not in seed/photos/`);
  const credit = photoCredits.find((c) => c.file === file);
  if (!credit?.author || !credit.license) problems.push(`photo "${file}" has no author/licence in seed/photos/credits.json`);
  if (!creditsMd.includes("`" + file + "`")) problems.push(`photo "${file}" has no row in seed/photos/CREDITS.md`);
  return problems;
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

// Refuse to run on a seed file that could make cleanup reach beyond the demo accounts.
function validateSeed(data: SeedFile): Set<string> {
  const problems: string[] = [];
  const emails = new Set<string>();
  for (const { login_email } of [...(data.admins ?? []), ...data.customers, ...data.vendors]) {
    const email = normalizeEmail(login_email ?? "");
    if (!email.endsWith(DEMO_DOMAIN) || email.length <= DEMO_DOMAIN.length) {
      problems.push(`login email "${login_email}" does not end in ${DEMO_DOMAIN}`);
    }
    if (emails.has(email)) problems.push(`login email "${login_email}" is listed twice`);
    emails.add(email);
  }
  const vendorKeys = new Set<string>();
  for (const vendor of data.vendors) {
    if (vendorKeys.has(vendor.key)) problems.push(`vendor key "${vendor.key}" is listed twice`);
    vendorKeys.add(vendor.key);
  }
  const productKeys = new Set<string>();
  for (const product of data.products) {
    if (!vendorKeys.has(product.vendor_key)) {
      problems.push(`product "${product.name}" has unknown vendor_key "${product.vendor_key}"`);
    }
    const key = `${product.vendor_key}|${product.name}`;
    if (productKeys.has(key)) problems.push(`product "${product.name}" is listed twice for ${product.vendor_key}`);
    productKeys.add(key);
    problems.push(...photoProblems(product));
    for (const g of product.options ?? []) {
      if (!g.options?.length) problems.push(`option group "${g.name}" of "${product.name}" has no options`);
      if (g.kind === "many" && !(g.max_choices && g.max_choices >= 1 && g.max_choices <= g.options.length)) {
        problems.push(`option group "${g.name}" of "${product.name}" needs max_choices from 1 to ${g.options.length}`);
      }
      if (g.kind === "one" && g.max_choices !== undefined) {
        problems.push(`option group "${g.name}" of "${product.name}" is 'one' and can't have max_choices`);
      }
    }
  }
  if (problems.length > 0) {
    console.error("Seed file problems:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  return emails;
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as NonNullable<T>;
}

// ---------------------------------------------------------------------------
// Cleanup (only the demo accounts named in the seed file)
// ---------------------------------------------------------------------------

async function findDemoUsers(demoEmails: Set<string>) {
  const found: { id: string; email: string }[] = [];
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`list users: ${error.message}`);
    for (const user of data.users) {
      const email = user.email ? normalizeEmail(user.email) : "";
      if (demoEmails.has(email)) found.push({ id: user.id, email });
    }
    if (data.users.length < perPage) break;
  }
  return found;
}

// All file paths under "<folder>/" in the product-photos bucket (folders are walked too).
async function listPhotoFiles(folder: string): Promise<string[]> {
  const files: string[] = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const entries = must(
      await admin.storage.from(BUCKET).list(folder, { limit, offset }),
      `list photos in ${folder}`,
    );
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (entry.id === null) files.push(...(await listPhotoFiles(path))); // a sub-folder
      else files.push(path);
    }
    if (entries.length < limit) break;
  }
  return files;
}

async function deleteDemoUsers(demoEmails: Set<string>) {
  const users = await findDemoUsers(demoEmails);
  // Step 17: the demo admin's log (its reports go with their reporters through the cascade).
  if (users.length) {
    must(await admin.from("admin_actions").delete().in("admin_id", users.map((u) => u.id)), "remove the demo admin log");
  }
  let photos = 0;
  for (const user of users) {
    const files = await listPhotoFiles(user.id);
    if (files.length > 0) {
      must(await admin.storage.from(BUCKET).remove(files), `remove photos of ${user.email}`);
      photos += files.length;
    }
    // Cascades: profiles -> vendors -> operating_hours, products, orders -> items, history.
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw new Error(`delete ${user.email}: ${error.message}`);
  }
  console.log(`  removed ${users.length} demo users and ${photos} product photos`);
}

// Step 18: a demo account deleted in the app leaves a "Deleted user" profile (its login is
// gone, so deleteDemoUsers() can't find it). Removes (1) such profiles that own a demo
// store (the store and its orders go with them), then (2) "Deleted user" profiles left
// with nothing: no orders, no store, no reports.
async function deleteLeftoverDemoProfiles() {
  const stores = must(await admin.from("vendors").select("owner_id").eq("is_demo", true), "list demo stores");
  const owners = stores.map((s: { owner_id: string }) => s.owner_id);
  let removed = 0;
  if (owners.length) {
    const gone = must(
      await admin.from("profiles").select("id").in("id", owners).not("deleted_at", "is", null),
      "find deleted demo store owners",
    );
    for (const p of gone as { id: string }[]) {
      const files = await listPhotoFiles(p.id);
      if (files.length) must(await admin.storage.from(BUCKET).remove(files), "remove leftover photos");
      must(await admin.from("profiles").delete().eq("id", p.id), "remove a deleted demo store owner");
      removed++;
    }
  }
  const leftovers = must(await admin.from("profiles").select("id").not("deleted_at", "is", null), "find deleted accounts");
  for (const p of leftovers as { id: string }[]) {
    const counts = await Promise.all([
      admin.from("orders").select("id", { count: "exact", head: true }).eq("customer_id", p.id),
      admin.from("vendors").select("id", { count: "exact", head: true }).eq("owner_id", p.id),
      admin.from("reports").select("id", { count: "exact", head: true }).eq("reporter_id", p.id),
    ]);
    if (counts.some((c) => c.error)) throw new Error(`check a deleted account: ${counts.find((c) => c.error)?.error?.message}`);
    if (counts.every((c) => (c.count ?? 0) === 0)) {
      must(await admin.from("profiles").delete().eq("id", p.id), "remove an empty deleted account");
      removed++;
    }
  }
  if (removed) console.log(`  removed ${removed} leftover "Deleted user" profiles`);
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

async function createUser(
  email: string,
  metadata: { role: "customer" | "vendor"; full_name: string; phone: string; address?: string },
) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: password!,
    email_confirm: true,
    // The sign-up trigger builds the profile row from this. Step 18: the demo accounts are
    // marked as having agreed to the current Privacy Notice.
    user_metadata: { ...metadata, privacy_version: PRIVACY_VERSION },
  });
  if (error) throw new Error(`create ${email}: ${error.message}`);
  return data.user.id;
}

// ---------------------------------------------------------------------------
// Past orders and reviews (Step 11; Step 12 reuses them)
// ---------------------------------------------------------------------------

// Small fixed-seed random numbers (mulberry32), so every run makes the same orders.
function makeRandom(seedValue: number) {
  let a = seedValue;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = makeRandom(11);
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
function pick<T>(list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}
// n items without repeats; an item with weight 3 is picked about 3 times as often as one with 1.
function weightedSample<T>(list: readonly T[], n: number, weight: (x: T) => number): T[] {
  const left = [...list];
  const out: T[] = [];
  while (out.length < n && left.length) {
    let r = rand() * left.reduce((sum, x) => sum + weight(x), 0);
    let i = 0;
    while (i < left.length - 1 && (r -= weight(left[i])) > 0) i++;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}
function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const MIN_MS = 60_000;

// One past order. rating null = not rated (yet).
type PastPlan = {
  vendor: string; // vendor key
  customer: string; // email
  daysAgo: number;
  rating: number | null;
  comment?: string | null;
  reply?: boolean;
};

// The two demo customers' history: short and believable. Each has one unrated past order,
// so "Rate your order" shows in their Orders list.
const DEMO_PLANS: PastPlan[] = [
  { vendor: "v1", customer: "customer@klows.test", daysAgo: 12, rating: 5, comment: "Tasted just like home cooking. Still warm when I picked it up.", reply: true },
  { vendor: "v6", customer: "customer@klows.test", daysAgo: 6, rating: 4, comment: null, reply: false },
  { vendor: "n2", customer: "customer@klows.test", daysAgo: 3, rating: null },
  { vendor: "v3", customer: "customer2@klows.test", daysAgo: 20, rating: 5, comment: "Soft and not too sweet. Will order again for my mom's birthday.", reply: true },
  { vendor: "v11", customer: "customer2@klows.test", daysAgo: 9, rating: 4, comment: "Good snacks, but the drink was a bit sweet for me.", reply: false },
  { vendor: "n1", customer: "customer2@klows.test", daysAgo: 2, rating: null },
];

// Step 12: Ate Lorna (the demo vendor) gets more past orders, so her Insights screen
// (orders per day, busiest hours) has something to show. Other stores get 5-8; the
// nearby-city stores (c1-c8, 6-16 km from the demo campus) a few.
const PAST_ORDERS: Record<string, number> = { v1: 28, c1: 4, c2: 4, c3: 5, c4: 5, c5: 4, c6: 4, c7: 3 };
// Stores added later get their past orders' food picked after the older stores' (in the
// order they were added), so adding them didn't change what the older stores' past orders
// contain: the nearby-city stores (c1-c8), then the 9 AM - 5 PM stores added for the thesis
// defense (k1-k10 around campus, m1-m10 farther in Imus, t1-t10 in nearby cities).
const ADDED_LATER = [/^c\d+$/, /^[kmt]\d+$/];
const addedLater = (key: string) => ADDED_LATER.findIndex((r) => r.test(key)) + 1;

// Order times lean toward lunch, early dinner and late evening (minutes after midnight), so
// "Busiest hours" has a shape.
const MEAL_PEAKS = [12 * 60 + 15, 18 * 60 + 30, 21 * 60 + 30];

// Stores that stay "New" (fewer than 3 reviews): [orders, reviews].
const NEW_STORES: Record<string, [number, number]> = { v7: [1, 1], v9: [2, 2], n4: [2, 1], c8: [2, 1], k9: [2, 1], t4: [1, 1] };

const RATING_MIX = {
  great: [5, 5, 5, 5, 4, 4],
  good: [5, 5, 4, 4, 4, 3],
  mixed: [5, 4, 4, 3, 3, 2],
} as const;
type Mix = keyof typeof RATING_MIX;
// How some stores tend to be rated; the others are picked at random.
const STORE_MIX: Record<string, Mix> = { v1: "great", v3: "great", n2: "great", v12: "mixed" };

const COMMENTS: Record<number, string[]> = {
  5: [
    "Masarap! Will order again.",
    "Tasted just like home cooking.",
    "Generous servings and still hot when I got it.",
    "Super sulit for the price.",
    "Fast and friendly. Thank you po!",
    "My kids loved it.",
    "The best in our area, promise.",
    "Ready right on time. Very good.",
  ],
  4: [
    "Good food, a little late but worth the wait.",
    "Tasty. Could use a bit more sauce.",
    "Sulit and filling. Will try the other items next time.",
    "Nice and fresh. The packaging could be better.",
    "Good overall, slightly salty for me.",
  ],
  3: [
    "Okay lang. A bit cold when I picked it up.",
    "The portion was smaller than I expected.",
    "Taste was fine but I waited 20 minutes more.",
  ],
  2: ["Too oily for me this time.", "My order was missing the sauce. Hope it's better next time."],
  1: ["Not what I ordered."],
};
const THANKS = [
  "Thank you po! See you again.",
  "Salamat po sa order! We're happy you liked it.",
  "Thank you for the kind words!",
  "Thank you! Tell your friends about us.",
];
const SORRY = [
  "Sorry about that po. We'll do better next time.",
  "Thank you for telling us. Next time we'll make sure it's right.",
];

type Customer = { email: string; id: string; address: string };
type DraftPlan = PastPlan & { createdAt: Date };

// "YYYY-MM-DD", n days before today in the seed stores' time zone.
function localDateDaysAgo(daysAgo: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SEED_PLACE.timezone }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

// A time inside the store's hours on that day, leaving room to make the food. Never the
// same instant twice (orders are matched back by store, customer and time).
function orderTime(v: SeedVendor, date: string, used: Set<number>): Date {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
  const ranges = v.operating_hours.filter((h) => h.day_of_week === dow);
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const range = pick(ranges.length ? ranges : v.operating_hours);
  const start = toMin(range.opens) + 10;
  const end = Math.max(start, toMin(range.closes) - Math.min(v.prep_minutes, 60) - 15);
  const pad = (n: number) => String(n).padStart(2, "0");
  // The best of 3 random minutes: the one closest to a meal peak (around the clock).
  const offPeak = (m: number) => Math.min(...MEAL_PEAKS.map((p) => Math.min(Math.abs(m - p), 1440 - Math.abs(m - p))));
  for (;;) {
    const m = [between(start, end), between(start, end), between(start, end)].sort((a, b) => offPeak(a) - offPeak(b))[0];
    const at = new Date(`${date}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:${pad(between(0, 59))}${SEED_UTC_OFFSET}`);
    if (!used.has(at.getTime())) {
      used.add(at.getTime());
      return at;
    }
  }
}

async function createPastOrders(
  customers: Customer[],
  vendorIdByKey: Map<string, string>,
  ownerIdByKey: Map<string, string>,
  productRows: { id: string; vendor_id: string; name: string }[],
) {
  const byEmail = new Map(customers.map((c) => [c.email, c]));
  const others = customers.slice(DEMO_CUSTOMERS);
  const used = new Set<number>();
  const vendorOf = (key: string) => seed.vendors.find((x) => x.key === key)!;

  // 1. Who ordered where and when, and how they rated it.
  const plans: DraftPlan[] = [];
  for (const plan of DEMO_PLANS) {
    if (!vendorIdByKey.has(plan.vendor) || !byEmail.has(plan.customer)) continue;
    plans.push({ ...plan, createdAt: orderTime(vendorOf(plan.vendor), localDateDaysAgo(plan.daysAgo), used) });
  }
  for (const v of seed.vendors) {
    const fixed = NEW_STORES[v.key];
    const count = fixed ? fixed[0] : (PAST_ORDERS[v.key] ?? between(5, 8));
    const mix = RATING_MIX[STORE_MIX[v.key] ?? pick<Mix>(["great", "good", "good", "mixed"])];
    // Two regulars per store, so some customers order from the same store more than once.
    const regulars = shuffled(others).slice(0, 2);
    const mine: DraftPlan[] = [];
    for (let i = 0; i < count; i++) {
      const c = rand() < 0.55 ? pick(regulars) : pick(others);
      const daysAgo = between(1, 30);
      mine.push({
        vendor: v.key,
        customer: c.email,
        daysAgo,
        rating: rand() < 0.72 ? pick(mix) : null,
        createdAt: orderTime(v, localDateDaysAgo(daysAgo), used),
      });
    }
    if (fixed) {
      mine.forEach((o, i) => (o.rating = i < fixed[1] ? pick(mix) : null));
    } else {
      // A rated store needs at least 3 reviews (counting the demo customers' ones).
      const demoReviews = plans.filter((p) => p.vendor === v.key && p.rating !== null).length;
      for (const o of mine) {
        if (mine.filter((x) => x.rating !== null).length + demoReviews >= 3) break;
        if (o.rating === null) o.rating = pick(mix);
      }
    }
    for (const o of mine) {
      if (o.rating === null) continue;
      o.comment = rand() < 0.75 ? pick(COMMENTS[o.rating]) : null;
      o.reply = rand() < 0.5;
    }
    if (v.key === "v1") {
      // Ate Lorna (the demo vendor) has replied to all but her two newest reviews.
      const rated = mine.filter((o) => o.rating !== null).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      rated.forEach((o, i) => (o.reply = i >= 2));
    }
    plans.push(...mine);
  }
  plans.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  // 2. The rows. Inserted directly with the secret key: these are history, not new orders
  // (new orders only ever go through place_order()).
  const menuOf = (key: string) => {
    const vendorId = vendorIdByKey.get(key)!;
    return seed.products
      .filter((p) => p.vendor_key === key && p.is_available)
      .map((p) => {
        // Required single choices take their first available option (e.g. "Regular").
        const options = (p.options ?? [])
          .filter((g) => g.kind === "one" && g.required)
          .map((g) => {
            const o = g.options.find((x) => x.is_available !== false)!;
            return { group: g.name, name: o.name, extra_price: o.extra_price };
          });
        const row = productRows.find((r) => r.vendor_id === vendorId && r.name === p.name)!;
        return {
          id: row.id,
          name: p.name,
          popular: p.popular,
          unit: p.price + options.reduce((n, o) => n + o.extra_price, 0),
          options,
        };
      });
  };
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const laterLast = (a: DraftPlan, b: DraftPlan) => addedLater(a.vendor) - addedLater(b.vendor);
  const drafts = [...plans].sort(laterLast).map((plan) => {
    const v = vendorOf(plan.vendor);
    const customer = byEmail.get(plan.customer)!;
    const owner = ownerIdByKey.get(v.key)!;
    // The store's popular food is picked about 3 times as often (Step 12's best sellers).
    const lines = weightedSample(menuOf(v.key), pick([1, 1, 2, 2, 3]), (p) => (p.popular ? 3 : 1)).map((p) => ({
      ...p,
      qty: pick([1, 1, 1, 1, 2, 2, 3]),
    }));
    const subtotalOf = () => lines.reduce((n, l) => n + l.unit * l.qty, 0);
    while (subtotalOf() < v.min_order) lines[0].qty++;
    const delivery = v.offers_delivery && (!v.offers_pickup || rand() < 0.4);
    const subtotal = Math.round(subtotalOf() * 100) / 100;
    const fee = delivery ? v.delivery_fee : 0;

    const t0 = plan.createdAt.getTime();
    const accepted = t0 + between(1, 5) * MIN_MS;
    const preparing = accepted + between(2, 8) * MIN_MS;
    const ready = Math.max(preparing + 5 * MIN_MS, t0 + v.prep_minutes * MIN_MS);
    const completed = ready + between(5, 25) * MIN_MS;
    const reviewed = Math.min(now - 10 * MIN_MS, completed + between(30, 36 * 60) * MIN_MS);
    const replied = Math.min(now - 5 * MIN_MS, reviewed + between(60, 20 * 60) * MIN_MS);

    return {
      order: {
        customer_id: customer.id,
        vendor_id: vendorIdByKey.get(v.key)!,
        fulfillment: delivery ? "delivery" : "pickup",
        delivery_address: delivery ? customer.address : null,
        subtotal,
        delivery_fee: fee,
        total: subtotal + fee,
        payment_method: "cash",
        status: "completed",
        note: null,
        created_at: iso(t0),
        updated_at: iso(completed),
        ended_at: iso(completed),
        requested_at: null,
      },
      items: lines.map((l) => ({ product_id: l.id, name: l.name, price: l.unit, qty: l.qty, options: l.options })),
      history: [
        { status: "pending", changed_by: customer.id, created_at: iso(t0) },
        { status: "accepted", changed_by: owner, created_at: iso(accepted) },
        { status: "preparing", changed_by: owner, created_at: iso(preparing) },
        { status: delivery ? "out_for_delivery" : "ready_for_pickup", changed_by: owner, created_at: iso(ready) },
        { status: "completed", changed_by: owner, created_at: iso(completed) },
      ],
      review:
        plan.rating === null
          ? null
          : {
              customer_id: customer.id,
              vendor_id: vendorIdByKey.get(v.key)!,
              rating: plan.rating,
              comment: plan.comment ?? null,
              created_at: iso(reviewed),
              vendor_reply: plan.reply ? pick(plan.rating >= 4 ? THANKS : SORRY) : null,
              replied_at: plan.reply ? iso(replied) : null,
            },
    };
  });
  // Inserted oldest first, so order numbers go up with time.
  drafts.sort((a, b) => Date.parse(a.order.created_at) - Date.parse(b.order.created_at));

  const inserted = must(
    await admin
      .from("orders")
      .insert(drafts.map((d) => d.order))
      .select("id, vendor_id, customer_id, created_at"),
    "insert past orders",
  );
  const keyOf = (vendorId: string, customerId: string, at: string) => `${vendorId}|${customerId}|${Date.parse(at)}`;
  const idByKey = new Map(inserted.map((o) => [keyOf(o.vendor_id, o.customer_id, o.created_at), o.id as number]));
  const idOf = (d: (typeof drafts)[number]) => {
    const id = idByKey.get(keyOf(d.order.vendor_id, d.order.customer_id, d.order.created_at));
    if (!id) throw new Error("A past order was not saved");
    return id;
  };

  const items = drafts.flatMap((d) => d.items.map((i) => ({ ...i, order_id: idOf(d) })));
  const history = drafts.flatMap((d) => d.history.map((h) => ({ ...h, order_id: idOf(d) })));
  const reviews = drafts.flatMap((d) => (d.review ? [{ ...d.review, order_id: idOf(d) }] : []));
  must(await admin.from("order_items").insert(items), "insert past order items");
  must(await admin.from("order_status_history").insert(history), "insert past order history");
  // reviewer_name ("Juan D.") is filled in by the reviews trigger.
  must(await admin.from("reviews").insert(reviews), "insert reviews");

  const reviewCount = (key: string) => reviews.filter((r) => r.vendor_id === vendorIdByKey.get(key)).length;
  return {
    orders: drafts.length,
    items: items.length,
    history: history.length,
    reviews: reviews.length,
    replies: reviews.filter((r) => r.vendor_reply).length,
    newStores: seed.vendors.filter((v) => reviewCount(v.key) < 3).map((v) => v.name),
  };
}

// Step 17: two open reports so /admin isn't empty (and is a backup for the live demo). Both
// point to real seeded targets, so "View" opens them. Ate Lorna (v1) is left alone: the live
// demo has her report a review herself.
async function createDemoReports(
  customers: Customer[],
  vendorIdByKey: Map<string, string>,
  ownerIdByKey: Map<string, string>,
): Promise<string[]> {
  const made: string[] = [];
  const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * MIN_MS).toISOString();

  // 1. A customer reports a store (one of the "New" stores, with few orders).
  const storeKey = Object.keys(NEW_STORES)[0];
  const reporter = customers.find((c) => c.email === "customer2@klows.test") ?? customers[1];
  const storeName = seed.vendors.find((v) => v.key === storeKey)!.name;
  must(
    await admin.from("reports").insert({
      reporter_id: reporter.id,
      target_type: "store",
      target_id: vendorIdByKey.get(storeKey)!,
      reason: "Fake account",
      note: "The menu photos look copied from another page, and nobody answered when I called the number.",
      created_at: hoursAgo(26),
    }),
    "insert demo store report",
  );
  made.push(`store ${storeName} (by ${reporter.email})`);

  // 2. A vendor reports the lowest-rated review of their store (not Ate Lorna's).
  const ownerByVendorId = new Map([...vendorIdByKey].map(([key, id]) => [id, ownerIdByKey.get(key)!]));
  const candidates = [...vendorIdByKey].filter(([key]) => key !== "v1").map(([, id]) => id);
  const review = must(
    await admin
      .from("reviews")
      .select("id, vendor_id, rating")
      .in("vendor_id", candidates)
      .not("comment", "is", null)
      .order("rating", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(1)
      .single(),
    "find a review to report",
  );
  must(
    await admin.from("reports").insert({
      reporter_id: ownerByVendorId.get(review.vendor_id)!,
      target_type: "review",
      target_id: String(review.id),
      reason: "Other",
      note: "This customer picked up the order complete and checked it with us. The review isn't true.",
      created_at: hoursAgo(3),
    }),
    "insert demo review report",
  );
  const reviewStore = seed.vendors.find((v) => vendorIdByKey.get(v.key) === review.vendor_id)!;
  made.push(`${review.rating}-star review of ${reviewStore.name} (by ${normalizeEmail(reviewStore.login_email)})`);
  return made;
}

async function main() {
  const demoEmails = validateSeed(seed);

  console.log("Removing old demo data...");
  await deleteDemoUsers(demoEmails);
  await deleteLeftoverDemoProfiles();

  console.log("Creating customers...");
  const customerIds: string[] = [];
  for (const c of seed.customers) {
    customerIds.push(
      await createUser(normalizeEmail(c.login_email), {
        role: "customer",
        full_name: c.full_name,
        phone: c.phone,
        address: c.address,
      }),
    );
  }

  console.log("Creating vendors...");
  const vendorIdByKey = new Map<string, string>();
  const ownerIds: string[] = [];
  for (const v of seed.vendors) {
    // The seed file has no owner names; the store name is used for the vendor's profile.
    const ownerId = await createUser(normalizeEmail(v.login_email), {
      role: "vendor",
      full_name: v.name,
      phone: v.contact_phone,
    });
    ownerIds.push(ownerId);

    const vendor = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: ownerId,
          name: v.name,
          vendor_type: v.vendor_type,
          tagline: v.tagline,
          description: v.description,
          area: v.area,
          ...SEED_PLACE,
          city: v.city ?? SEED_PLACE.city,
          // Made-up store: "Demo store" on its card and storefront. Only the secret key can
          // set it (the vendors trigger clears it on a user's own insert).
          is_demo: true,
          location: `SRID=4326;POINT(${v.lng} ${v.lat})`, // WKT order is longitude, latitude
          pickup_address: v.pickup_address,
          contact_phone: v.contact_phone,
          offers_pickup: v.offers_pickup,
          offers_delivery: v.offers_delivery,
          delivery_fee: v.delivery_fee,
          delivery_radius_km: v.delivery_radius_km ?? 3,
          min_order: v.min_order,
          prep_minutes: v.prep_minutes,
          is_open: v.is_open,
          daily_capacity: v.daily_capacity,
        })
        .select("id")
        .single(),
      `insert vendor ${v.name}`,
    );
    vendorIdByKey.set(v.key, vendor.id);

    must(
      await admin.from("operating_hours").insert(
        v.operating_hours.map((h) => ({
          vendor_id: vendor.id,
          day_of_week: h.day_of_week,
          opens: h.opens,
          closes: h.closes,
        })),
      ),
      `insert hours for ${v.name}`,
    );
  }

  console.log("Uploading product photos...");
  // One file per product (seed-<n>-<photo>) in the vendor's own folder, where the app keeps a
  // vendor's uploads: replacing or removing one product's photo deletes only that file.
  const ownerByVendorKey = new Map(seed.vendors.map((v, i) => [v.key, ownerIds[i]]));
  const photoUrls = new Map<number, string>();
  for (const [n, p] of seed.products.entries()) {
    if (!p.photo) continue;
    const path = `${ownerByVendorKey.get(p.vendor_key)}/seed-${n + 1}-${p.photo}`;
    const body = readFileSync(new URL(p.photo, photosDir));
    let error: { message: string } | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      // upsert: a retried upload just writes the same file again.
      ({ error } = await admin.storage.from(BUCKET).upload(path, body, { contentType: "image/jpeg", upsert: true }));
      if (!error) break;
    }
    if (error) throw new Error(`upload photo ${p.photo} for ${p.name}: ${error.message}`);
    photoUrls.set(n, admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
  }
  console.log(`  uploaded ${photoUrls.size} photos`);

  console.log("Creating products...");
  const productRows = must(
    await admin
      .from("products")
      .insert(
        seed.products.map((p, n) => ({
          vendor_id: vendorIdByKey.get(p.vendor_key)!,
          name: p.name,
          description: p.description,
          price: p.price,
          category: p.category,
          emoji: p.emoji,
          is_available: p.is_available,
          popular: p.popular,
          photo_url: photoUrls.get(n) ?? null,
        })),
      )
      .select("id, vendor_id, name"),
    "insert products",
  );

  console.log("Creating product options...");
  for (const p of seed.products) {
    if (!p.options?.length) continue;
    const vendorId = vendorIdByKey.get(p.vendor_key)!;
    const productId = productRows.find((r) => r.vendor_id === vendorId && r.name === p.name)!.id;
    for (const [gi, g] of p.options.entries()) {
      const group = must(
        await admin
          .from("option_groups")
          .insert({
            product_id: productId,
            name: g.name,
            kind: g.kind,
            required: g.required,
            max_choices: g.kind === "many" ? g.max_choices : null,
            sort_order: gi + 1,
          })
          .select("id")
          .single(),
        `insert option group ${g.name} for ${p.name}`,
      );
      must(
        await admin.from("options").insert(
          g.options.map((o, oi) => ({
            group_id: group.id,
            name: o.name,
            extra_price: o.extra_price,
            is_available: o.is_available ?? true,
            sort_order: oi + 1,
          })),
        ),
        `insert options of ${g.name} for ${p.name}`,
      );
    }
  }

  console.log("Creating past orders and reviews...");
  const customers = seed.customers.map((c, i) => ({ email: normalizeEmail(c.login_email), id: customerIds[i], address: c.address }));
  const ownerIdByKey = new Map(seed.vendors.map((v, i) => [v.key, ownerIds[i]]));
  const past = await createPastOrders(customers, vendorIdByKey, ownerIdByKey, productRows);

  console.log("Creating the admin and demo reports...");
  const adminIds: string[] = [];
  for (const a of seed.admins ?? []) {
    // Created as a customer (the sign-up trigger never makes admins), then promoted here.
    const id = await createUser(normalizeEmail(a.login_email), { role: "customer", full_name: a.full_name, phone: "" });
    must(await admin.from("profiles").update({ role: "admin" }).eq("id", id).select("id").single(), `make ${a.login_email} admin`);
    adminIds.push(id);
  }
  const reports = await createDemoReports(customers, vendorIdByKey, ownerIdByKey);

  // Check what landed, counting only rows that belong to the demo accounts.
  const vendorIds = [...vendorIdByKey.values()];
  const counts = {
    profiles: (await admin.from("profiles").select("id", { count: "exact", head: true }).in("id", [...customerIds, ...ownerIds])).count,
    vendors: (await admin.from("vendors").select("id", { count: "exact", head: true }).in("owner_id", ownerIds)).count,
    demo: (await admin.from("vendors").select("id", { count: "exact", head: true }).in("owner_id", ownerIds).eq("is_demo", true)).count,
    closed: (await admin.from("vendors").select("id", { count: "exact", head: true }).in("owner_id", ownerIds).eq("is_open", false)).count,
    hours: (await admin.from("operating_hours").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    products: (await admin.from("products").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    unavailable: (await admin.from("products").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds).eq("is_available", false)).count,
    photos: (await admin.from("products").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds).not("photo_url", "is", null)).count,
    groups: (await admin.from("option_groups").select("id", { count: "exact", head: true }).in("product_id", productRows.map((r) => r.id))).count,
    options: (await admin.from("options").select("id, option_groups!inner(product_id)", { count: "exact", head: true }).in("option_groups.product_id", productRows.map((r) => r.id))).count,
    orders: (await admin.from("orders").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    order_items: (await admin.from("order_items").select("id, orders!inner(vendor_id)", { count: "exact", head: true }).in("orders.vendor_id", vendorIds)).count,
    history: (await admin.from("order_status_history").select("id, orders!inner(vendor_id)", { count: "exact", head: true }).in("orders.vendor_id", vendorIds)).count,
    reviews: (await admin.from("reviews").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    replies: (await admin.from("reviews").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds).not("vendor_reply", "is", null)).count,
    admins: (await admin.from("profiles").select("id", { count: "exact", head: true }).in("id", adminIds).eq("role", "admin")).count,
    reports: (await admin.from("reports").select("id", { count: "exact", head: true }).in("reporter_id", [...customerIds, ...ownerIds]).eq("status", "open")).count,
  };
  const expected = {
    profiles: seed.customers.length + seed.vendors.length,
    vendors: seed.vendors.length,
    demo: seed.vendors.length,
    closed: seed.vendors.filter((v) => !v.is_open).length,
    hours: seed.vendors.reduce((n, v) => n + v.operating_hours.length, 0),
    products: seed.products.length,
    unavailable: seed.products.filter((p) => !p.is_available).length,
    photos: seed.products.filter((p) => p.photo).length,
    groups: seed.products.reduce((n, p) => n + (p.options?.length ?? 0), 0),
    options: seed.products.reduce((n, p) => n + (p.options ?? []).reduce((m, g) => m + g.options.length, 0), 0),
    orders: past.orders,
    order_items: past.items,
    history: past.history,
    reviews: past.reviews,
    replies: past.replies,
    admins: (seed.admins ?? []).length,
    reports: reports.length,
  };
  console.log("\nLoaded:");
  let ok = true;
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    const match = counts[key] === expected[key];
    ok &&= match;
    console.log(`  ${match ? "ok " : "BAD"}  ${key.padEnd(12)} ${counts[key]} (expected ${expected[key]})`);
  }
  if (!ok) throw new Error("Counts do not match the seed file");

  console.log(
    `\nPast orders: ${past.orders} completed over the last 30 days, ${past.reviews} reviews ` +
      `(${past.replies} with a vendor reply). "New" stores (fewer than 3 reviews): ${past.newStores.join(", ")}.`,
  );

  console.log(`Open demo reports for /admin: ${reports.join("; ")}.`);

  await printStoreTable(vendorIdByKey);

  console.log("\nDemo logins (password = SEED_PASSWORD from .env.local):");
  for (const a of seed.admins ?? []) {
    console.log(`  admin     ${normalizeEmail(a.login_email).padEnd(24)} ${a.full_name}`);
  }
  for (const c of seed.customers.slice(0, DEMO_CUSTOMERS)) {
    console.log(`  customer  ${normalizeEmail(c.login_email).padEnd(24)} ${c.full_name}`);
  }
  const more = seed.customers.slice(DEMO_CUSTOMERS).map((c) => normalizeEmail(c.login_email));
  if (more.length) {
    console.log(`  + ${more.length} more customers (past orders and reviews, same password): ${more[0]} to ${more[more.length - 1]}`);
  }
  for (const v of seed.vendors) {
    const status = v.is_open ? "" : "  (closed)";
    console.log(`  vendor    ${normalizeEmail(v.login_email).padEnd(24)} ${v.name}${status}`);
  }
}

// A geography point as Supabase returns it (hex EWKB) -> [lat, lng].
function ewkbPoint(hex: string): [number, number] {
  const b = Buffer.from(hex, "hex");
  const le = b[0] === 1;
  const type = le ? b.readUInt32LE(1) : b.readUInt32BE(1);
  const at = type & 0x20000000 ? 9 : 5; // skip the SRID when it is there
  const x = le ? b.readDoubleLE(at) : b.readDoubleBE(at);
  const y = le ? b.readDoubleLE(at + 8) : b.readDoubleBE(at + 8);
  return [y, x];
}

function metersBetween([lat1, lng1]: [number, number], [lat2, lng2]: [number, number]): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

// Where the stores are, seen from the demo location (the CvSU Imus campus): the distance a
// customer there gets is from the store's public point (100-200 m from the pin, picked by
// the database), so the filter sets can be checked here.
async function printStoreTable(vendorIdByKey: Map<string, string>) {
  const rows = must(
    await admin.from("vendors").select("id, public_location, location").in("id", [...vendorIdByKey.values()]),
    "read store points",
  ) as { id: string; public_location: string; location: string }[];
  const campus: [number, number] = [seed.default_location.lat, seed.default_location.lng];
  const table = seed.vendors.map((v) => {
    const row = rows.find((x) => x.id === vendorIdByKey.get(v.key))!;
    const km = metersBetween(campus, ewkbPoint(row.public_location)) / 1000;
    const offset = metersBetween(ewkbPoint(row.location), ewkbPoint(row.public_location));
    return { v, km, offset };
  });
  table.sort((a, b) => a.km - b.km);
  console.log(`\nStores seen from ${seed.default_location.label} (km = what a customer there gets):`);
  for (const { v, km, offset } of table) {
    const place = `${v.area}${v.city && v.city !== SEED_PLACE.city ? `, ${v.city}` : ""}`;
    const delivery = v.offers_delivery ? `delivers ${v.delivery_radius_km ?? 3} km${km <= (v.delivery_radius_km ?? 3) ? " (to campus)" : ""}` : "pickup only";
    console.log(
      `  ${km.toFixed(2).padStart(5)} km  ${v.name.padEnd(40)} ${place.padEnd(34)} ${delivery.padEnd(26)} public point ${offset.toFixed(0)} m from pin`,
    );
  }
  const within = (km: number) => table.filter((t) => t.km <= km).length;
  console.log(`  Within 1 / 3 / 5 / 10 / 20 km: ${[1, 3, 5, 10, 20].map(within).join(" / ")} stores (day and night stores together).`);
}

main().catch((error) => {
  console.error("\nSeed failed:", error instanceof Error ? error.message : error);
  console.error("Fix the problem and run `npm run seed` again; it starts by removing the demo data.");
  process.exit(1);
});
