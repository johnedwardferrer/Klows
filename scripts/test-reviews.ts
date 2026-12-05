// Ratings and reviews test (Step 11). Run with: npm run test:reviews
//
// Part 1 (unit): the rules in src/lib/reviews.ts ("4.6 (23)" / "New", the 5-to-1 breakdown,
//   the average, the comment and reply checks, a message for every error code), and a scan
//   that no code selects '*' (or returns *) from reviews, whose customer_id is hidden.
// Part 2 (database): submit_review() and reply_to_review() and the table rules behind them
//   (RLS, column grants, the triggers): only the order's customer, only completed orders,
//   one review per order, ratings 1-5, comments up to 500; only the store's owner replies,
//   once; forged customer_id / vendor_id refused; customer_id unreadable while the app's own
//   lookups (loadMyOrders, loadOrderReviews, loadVendorOrder) still work; "Juan D." names;
//   rating_avg / rating_count in get_vendor() and nearby_vendors(). Uses ONLY its own
//   throwaway users and stores (@klows-reviewtest.test), placed in the ocean far from the
//   demo stores, and deletes everything at the end, even when a check fails or the run
//   stops. SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { loadMyOrders } from "../src/lib/orders.ts";
import {
  MAX_REVIEW_TEXT,
  REVIEW_CODES,
  REVIEW_COLUMNS,
  averageRating,
  breakdown,
  checkRating,
  checkReviewText,
  isNewStore,
  loadOrderReviews,
  ratingLabel,
  ratingText,
  reviewMessage,
} from "../src/lib/reviews.ts";
import { loadVendorOrder } from "../src/lib/vendor-orders.ts";
import { fetchNearby, numericVendor, type StoreVendor } from "../src/lib/vendors.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-reviewtest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-reviewtest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
// In the South Atlantic, far from every demo store (and from the other tests' spots).
const SPOT = { lat: -35, lng: -20 };
const OTHER_SPOT = { lat: -35.2, lng: -20.2 };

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
// ---------------------------------------------------------------------------

function filesUnder(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) filesUnder(path, out);
    else if (/\.(ts|tsx|sql)$/.test(name)) out.push(path);
  }
  return out;
}

function unitTests() {
  console.log("\nRating text and the New rule");
  check("4.6 from 23 reviews: 4.6 (23)", ratingText({ rating_avg: 4.6, rating_count: 23 }) === "4.6 (23)");
  check("4 shows one decimal: 4.0 (3)", ratingText({ rating_avg: 4, rating_count: 3 }) === "4.0 (3)");
  check("2 reviews: New", ratingText({ rating_avg: 5, rating_count: 2 }) === "New" && isNewStore({ rating_avg: 5, rating_count: 2 }));
  check("no reviews: New", ratingText({ rating_avg: null, rating_count: 0 }) === "New");
  check("3 reviews is no longer New", !isNewStore({ rating_avg: 3.7, rating_count: 3 }));
  check(
    "screen reader text",
    ratingLabel({ rating_avg: 4.6, rating_count: 23 }) === "Rated 4.6 out of 5 from 23 reviews" &&
      ratingLabel({ rating_avg: null, rating_count: 0 }) === "New store, no reviews yet" &&
      ratingLabel({ rating_avg: 5, rating_count: 1 }) === "New store, 1 review so far",
  );

  console.log("\nAverage and breakdown");
  check("average rounds to 1 decimal like the database: 5,4,4 = 4.3", averageRating([5, 4, 4]) === 4.3);
  check("average of 5,4 = 4.5 (half rounds up)", averageRating([5, 4]) === 4.5);
  check("no ratings: no average", averageRating([]) === null);
  const b = breakdown([5, 5, 4, 1]);
  check(
    "breakdown goes 5 to 1 with counts and bar widths",
    b.map((r) => `${r.stars}:${r.count}:${r.pct}`).join(" ") === "5:2:50 4:1:25 3:0:0 2:0:0 1:1:25",
    b,
  );
  check("breakdown with no reviews: all zero", breakdown([]).every((r) => r.count === 0 && r.pct === 0));

  console.log("\nChecks and messages");
  check("a rating must be 1 to 5", !checkRating(1) && !checkRating(5) && !!checkRating(0) && !!checkRating(6) && !!checkRating(null) && !!checkRating(4.5));
  check("comment is optional", checkReviewText("   ", "comment") === "");
  check("reply is required", checkReviewText("  ", "reply") === "Write a reply first.");
  check(`${MAX_REVIEW_TEXT} characters is fine, one more is not`, checkReviewText("a".repeat(500), "comment") === "" && /500/.test(checkReviewText("a".repeat(501), "reply")));
  check("spaces around the text don't count", checkReviewText(` ${"a".repeat(500)} `, "comment") === "");
  const generic = reviewMessage("SOMETHING_ELSE");
  check("every error code has its own message", REVIEW_CODES.every((c) => reviewMessage(c) !== generic && reviewMessage(c).length > 0));

  console.log("\ncustomer_id stays hidden");
  check("REVIEW_COLUMNS lists columns and leaves out customer_id", !REVIEW_COLUMNS.includes("*") && !REVIEW_COLUMNS.includes("customer_id"));
  const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const bad: string[] = [];
  for (const file of [...filesUnder(join(root, "src")), ...filesUnder(join(root, "supabase", "migrations"))]) {
    const text = readFileSync(file, "utf8");
    if (/from\(\s*["']reviews["']\s*\)[\s\S]{0,200}?\.select\(\s*(["']\*["'])?\s*\)/.test(text)) bad.push(`${file}: select('*') or select() on reviews`);
    if (/reviews[\s\S]{0,300}?returning\s+\*/i.test(text)) bad.push(`${file}: returning * on reviews`);
  }
  check("no select('*'), bare select() or returning * on reviews in the app or migrations", bad.length === 0, bad);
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
        // FK cascades remove the profile, store, orders and reviews.
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
}

type TestUser = { id: string; client: SupabaseClient };

async function makeUser(name: string, role: "customer" | "vendor", fullName: string): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: fullName, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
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
        timezone: "Asia/Manila",
        location: `SRID=4326;POINT(${spot.lng} ${spot.lat})`,
        offers_pickup: true,
        is_open: true,
        daily_capacity: 10,
      })
      .select("id")
      .single(),
    `insert ${name}`,
  );
  testStoreIds.push(store.id);
  // nearby_vendors() leaves out stores with no products (Step 13).
  must(
    await admin.from("products").insert({ vendor_id: store.id, name: "Test meal", price: 100, category: "rice", emoji: "🍛" }),
    `insert ${name} product`,
  );
  return store.id as string;
}

// Orders are made directly with the secret key (setup only): this test is about reviews,
// and the order path has its own tests (test:orders, test:vendor).
async function makeOrder(customer: TestUser, vendorId: string, status: string): Promise<number> {
  const row = must(
    await admin
      .from("orders")
      .insert({ customer_id: customer.id, vendor_id: vendorId, fulfillment: "pickup", subtotal: 100, total: 100, status })
      .select("id")
      .single(),
    `insert ${status} order`,
  );
  must(await admin.from("order_items").insert({ order_id: row.id, name: "Test meal", price: 100, qty: 1 }), "insert item");
  return Number(row.id);
}

const code = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const vendor = await makeUser("vendor", "vendor", "Review Test Vendor");
  const otherVendor = await makeUser("othervendor", "vendor", "Other Test Vendor");
  const juan = await makeUser("juan", "customer", "Juan Dela Cruz");
  const maria = await makeUser("maria", "customer", "Maria Clara Santos");
  const cher = await makeUser("cher", "customer", "Cher");

  const store = await makeStore(vendor, "Review Test Kitchen", SPOT);
  const otherStore = await makeStore(otherVendor, "Other Review Kitchen", OTHER_SPOT);

  const juan1 = await makeOrder(juan, store, "completed");
  const juan2 = await makeOrder(juan, store, "completed");
  const juanPending = await makeOrder(juan, store, "pending");
  const juanDeclined = await makeOrder(juan, store, "declined");
  const juanOther = await makeOrder(juan, otherStore, "completed");
  const mariaDone = await makeOrder(maria, store, "completed");
  const cherDone = await makeOrder(cher, store, "completed");

  const submit = (u: TestUser, orderId: number, rating: number | null, comment: string | null = null) =>
    u.client.rpc("submit_review", { p_order_id: orderId, p_rating: rating, p_comment: comment });
  const reply = (u: TestUser, reviewId: number, text: string) =>
    u.client.rpc("reply_to_review", { p_review_id: reviewId, p_reply: text });

  console.log("\nWho may review, and when");
  check("a pending order can't be reviewed (ORDER_NOT_COMPLETED)", code(await submit(juan, juanPending, 5)) === "ORDER_NOT_COMPLETED");
  check("a declined order can't be reviewed (ORDER_NOT_COMPLETED)", code(await submit(juan, juanDeclined, 5)) === "ORDER_NOT_COMPLETED");
  check("another customer can't review Juan's order (ORDER_NOT_FOUND)", code(await submit(maria, juan1, 1)) === "ORDER_NOT_FOUND");
  check("the vendor can't review their own customer's order (ORDER_NOT_FOUND)", code(await submit(vendor, juan1, 5)) === "ORDER_NOT_FOUND");
  check("an order that doesn't exist (ORDER_NOT_FOUND)", code(await submit(juan, 999_999_999, 5)) === "ORDER_NOT_FOUND");
  check("rating 0 is refused (INVALID_RATING)", code(await submit(juan, juan1, 0)) === "INVALID_RATING");
  check("rating 6 is refused (INVALID_RATING)", code(await submit(juan, juan1, 6)) === "INVALID_RATING");
  check("no rating is refused (INVALID_RATING)", code(await submit(juan, juan1, null)) === "INVALID_RATING");
  check("a 501-character comment is refused (COMMENT_TOO_LONG)", code(await submit(juan, juan1, 5, "a".repeat(501))) === "COMMENT_TOO_LONG");

  console.log("\nsubmit_review() with customer_id hidden");
  const first = await submit(juan, juan1, 5, "  Great food, still warm!  ");
  const reviewId = Number(first.data);
  check("Juan rates his completed order 5 stars: returns the review id", !first.error && Number.isSafeInteger(reviewId) && reviewId > 0, first.error?.message ?? first.data);
  check("a second review of the same order is refused (ALREADY_REVIEWED)", code(await submit(juan, juan1, 4)) === "ALREADY_REVIEWED");
  const mine = await juan.client.from("reviews").select(REVIEW_COLUMNS).eq("id", reviewId).single();
  check(
    "Juan reads it back with the listed columns: trimmed comment, name 'Juan D.', his store",
    !mine.error && mine.data?.comment === "Great food, still warm!" && mine.data?.reviewer_name === "Juan D." && mine.data?.vendor_id === store && Number(mine.data?.order_id) === juan1,
    mine.error?.message ?? mine.data,
  );
  const lookup = await loadOrderReviews(juan.client, [juan1, juan2, juanPending]);
  check("the customer's own review lookup by order (loadOrderReviews) finds it", lookup.size === 1 && lookup.get(juan1)?.rating === 5, [...lookup.keys()]);
  const juanOrders = await loadMyOrders(juan.client);
  check(
    "loadMyOrders: the reviewed order carries its review, the others don't",
    juanOrders.find((o) => o.id === juan1)?.review?.id === reviewId &&
      juanOrders.find((o) => o.id === juan2)?.review === null &&
      juanOrders.find((o) => o.id === juanPending)?.review === null,
  );

  console.log("\ncustomer_id can't be read");
  check("selecting customer_id is refused", !!(await cher.client.from("reviews").select("customer_id").eq("id", reviewId)).error);
  check("select('*') is refused", !!(await cher.client.from("reviews").select("*").eq("id", reviewId)).error);
  check("…even for the reviewer himself", !!(await juan.client.from("reviews").select("customer_id").eq("id", reviewId)).error);
  const anyone = await cher.client.from("reviews").select(REVIEW_COLUMNS).eq("vendor_id", store);
  check("any signed-in user reads the store's reviews", !anyone.error && anyone.data?.length === 1, anyone.error?.message);
  const anon = createClient(url!, publishableKey!, noSession);
  const anonRead = await anon.from("reviews").select("id").eq("vendor_id", store);
  check("a logged-out visitor reads nothing", !!anonRead.error || (anonRead.data ?? []).length === 0);

  console.log("\nDirect table writes follow the same rules");
  const forgedVendor = await juan.client.from("reviews").insert({ order_id: juan2, rating: 1, vendor_id: otherStore });
  check("inserting a chosen vendor_id is refused", !!forgedVendor.error, forgedVendor.error?.message);
  const forgedCustomer = await juan.client.from("reviews").insert({ order_id: juan2, rating: 1, customer_id: maria.id });
  check("inserting a chosen customer_id is refused", !!forgedCustomer.error, forgedCustomer.error?.message);
  const forgedName = await juan.client.from("reviews").insert({ order_id: juan2, rating: 1, reviewer_name: "Store Owner" });
  check("inserting a chosen reviewer_name is refused", !!forgedName.error, forgedName.error?.message);
  check("a direct insert for someone else's order is refused (RLS)", !!(await juan.client.from("reviews").insert({ order_id: mariaDone, rating: 1 })).error);
  check("a direct insert for a pending order is refused (RLS)", !!(await juan.client.from("reviews").insert({ order_id: juanPending, rating: 1 })).error);
  check("a direct rating of 9 is refused (check constraint)", !!(await juan.client.from("reviews").insert({ order_id: juan2, rating: 9 })).error);
  const direct = await juan.client.from("reviews").insert({ order_id: juan2, rating: 4, comment: "Good" });
  check("a direct insert with only order, rating and comment works (no returning)", !direct.error, direct.error?.message);
  const directRow = (await admin.from("reviews").select("customer_id, vendor_id, reviewer_name, created_at").eq("order_id", juan2).single()).data;
  check(
    "…and the trigger filled in customer, store, name and time",
    directRow?.customer_id === juan.id && directRow?.vendor_id === store && directRow?.reviewer_name === "Juan D." &&
      Math.abs(Date.parse(directRow?.created_at ?? "") - Date.now()) < 5 * 60_000,
    directRow,
  );
  check("a review on another store's order lands on that store", !(await submit(juan, juanOther, 2)).error);
  check("Maria (three names) rates 3 stars", !(await submit(maria, mariaDone, 3)).error);
  check("Cher (one name) rates 4 stars", !(await submit(cher, cherDone, 4, "")).error);
  const names = (await admin.from("reviews").select("order_id, reviewer_name, comment").in("order_id", [mariaDone, cherDone])).data ?? [];
  check(
    "names: 'Maria S.' and 'Cher'; an empty comment is saved as none",
    names.find((n) => Number(n.order_id) === mariaDone)?.reviewer_name === "Maria S." &&
      names.find((n) => Number(n.order_id) === cherDone)?.reviewer_name === "Cher" &&
      names.find((n) => Number(n.order_id) === cherDone)?.comment === null,
    names,
  );
  const tamper = await juan.client.from("reviews").update({ rating: 1 }).eq("id", reviewId);
  check("the customer can't change his rating afterwards", !!tamper.error, tamper.error?.message);

  console.log("\nVendor replies");
  check("a customer can't reply (REVIEW_NOT_FOUND)", code(await reply(juan, reviewId, "Thanks me")) === "REVIEW_NOT_FOUND");
  check("another store's vendor can't reply (REVIEW_NOT_FOUND)", code(await reply(otherVendor, reviewId, "Hi")) === "REVIEW_NOT_FOUND");
  check("an empty reply is refused (REPLY_REQUIRED)", code(await reply(vendor, reviewId, "   ")) === "REPLY_REQUIRED");
  check("a 501-character reply is refused (REPLY_TOO_LONG)", code(await reply(vendor, reviewId, "b".repeat(501))) === "REPLY_TOO_LONG");
  const replied = await reply(vendor, reviewId, "  Salamat po! See you again.  ");
  check("the store's owner replies", !replied.error, replied.error?.message);
  check("a second reply is refused (ALREADY_REPLIED)", code(await reply(vendor, reviewId, "Again")) === "ALREADY_REPLIED");
  const directReply = await vendor.client.from("reviews").update({ vendor_reply: "Changed my mind" }).eq("id", reviewId);
  check("changing the reply directly is refused too (ALREADY_REPLIED)", directReply.error?.message === "ALREADY_REPLIED", directReply.error?.message);
  const juan2Id = Number((await admin.from("reviews").select("id").eq("order_id", juan2).single()).data?.id);
  await juan.client.from("reviews").update({ vendor_reply: "Fake reply" }).eq("id", juan2Id);
  await otherVendor.client.from("reviews").update({ vendor_reply: "Fake reply" }).eq("id", juan2Id);
  const stillEmpty = (await admin.from("reviews").select("vendor_reply").eq("id", juan2Id).single()).data;
  check("the customer and another vendor can't write a reply directly (RLS)", stillEmpty?.vendor_reply === null, stillEmpty);
  const after = (await cher.client.from("reviews").select(REVIEW_COLUMNS).eq("id", reviewId).single()).data;
  check(
    "everyone sees the trimmed reply and its time",
    after?.vendor_reply === "Salamat po! See you again." && !!after?.replied_at && after?.rating === 5,
    after,
  );
  const vendorView = await loadVendorOrder(vendor.client, juan1);
  check("the vendor's order page loads the review with the reply (loadVendorOrder)", vendorView?.review?.vendor_reply === "Salamat po! See you again.");
  const vendorPending = await loadVendorOrder(vendor.client, juanPending);
  check("…and no review on a pending order", vendorPending?.review === null);

  console.log("\nStore ratings");
  // This store: Juan 5 and 4, Maria 3, Cher 4 = 16 / 4 = 4.0 from 4 reviews.
  const got = await cher.client.rpc("get_vendor", { p_vendor_id: store });
  const v = numericVendor(((got.data ?? []) as StoreVendor[])[0]);
  check("get_vendor(): rating_avg 4.0 from 4 reviews", v.rating_avg === 4 && v.rating_count === 4, { avg: v.rating_avg, count: v.rating_count });
  check("…shown as 4.0 (4)", ratingText(v) === "4.0 (4)");
  const near = await fetchNearby(cher.client, SPOT.lat, SPOT.lng, 1000);
  const mineNear = near.vendors.find((x) => x.id === store);
  check("nearby_vendors() (through fetchNearby) has the same rating", mineNear?.rating_avg === 4 && mineNear?.rating_count === 4, mineNear);
  const other = numericVendor(((await cher.client.rpc("get_vendor", { p_vendor_id: otherStore })).data as StoreVendor[])[0]);
  check("the other store has 1 review (2 stars): shown as New", other.rating_count === 1 && other.rating_avg === 2 && ratingText(other) === "New", other);
  const fresh = numericVendor(((await cher.client.rpc("get_vendor", { p_vendor_id: store })).data as StoreVendor[])[0]);
  check("a store's rating_count is a number and rating_avg a number (not strings)", typeof fresh.rating_count === "number" && typeof fresh.rating_avg === "number");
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
        const { count: reviews } = await admin.from("reviews").select("id", { count: "exact", head: true }).in("vendor_id", testStoreIds);
        check("cleanup: the test stores, their orders and reviews are gone", count === 0 && reviews === 0, { count, reviews });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
