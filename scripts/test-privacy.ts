// Privacy, consent and account deletion test (Step 18). Run with: npm run test:privacy
//
// Part 1 (unit): src/lib/privacy.ts (consent version, the checkbox value, which phone storage
//   keys are cleared, a message per error code).
// Part 2 (database + the server's delete code, src/lib/account-delete-server.ts):
//   - sign-up saves the consent time and notice version (none without, none for a bad one);
//   - delete_account() can't be run by the browser (customer, vendor, logged out);
//   - wrong password and active orders (customer and vendor) refuse and change nothing;
//   - "Done when": a customer signs up with consent, completes a real order (place_order,
//     every status step, a review, chat, a delivery order, a favorite), deletes the account,
//     and the vendor still sees the order from "Deleted user" with no phone, address,
//     spot or note; the review keeps its stars without the comment; the customer's messages
//     say "Message removed"; the vendor's notifications lose the name; favorites and own
//     notifications are gone; the login is gone; the leftover token can't order, message,
//     review, report or edit the profile; nobody sends the deleted account notifications;
//   - a vendor deletes: the store leaves nearby_vendors/get_vendor, place_order refuses it,
//     products/hours/favorites/photos are gone, the pin/phone/pickup address are cleared,
//     the name stays on the customer's order, replies and messages are removed;
//   - an admin can't be deleted; running it again is harmless; a script deleting a normal
//     login still removes everything (the trigger that replaced the cascade).
//   Uses ONLY its own throwaway users and stores (@klows-privacytest.test), in the ocean far
//   from the demo stores, deleted at the end (the "Deleted user" profiles and photos too),
//   even when a check fails or the run stops.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  ACTIVE_ORDER_STATUSES,
  PRIVACY_FIELD_VALUE,
  PRIVACY_VERSION,
  agreedToPrivacy,
  deleteAccountMessage,
  klowsStorageKeys,
  needsPrivacyConsent,
} from "../src/lib/privacy.ts";
import { deleteAccountWith, PHOTO_BUCKET_NAME } from "../src/lib/account-delete-server.ts";
import { REVIEW_COLUMNS } from "../src/lib/reviews.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-privacytest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-privacytest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
const newClient = () => createClient(url!, publishableKey!, noSession);
// In the South Atlantic, far from every demo store and the other tests' spots.
const SPOT = { lat: -45, lng: -20 };
const OTHER_SPOT = { lat: -45.3, lng: -20.3 };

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
const code = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function unitTests() {
  console.log("\nConsent rules");
  check("the notice version is a date", /^\d{4}-\d{2}-\d{2}$/.test(PRIVACY_VERSION));
  check("the current version needs no consent screen", !needsPrivacyConsent(PRIVACY_VERSION));
  check("none or an older version needs it", needsPrivacyConsent(null) && needsPrivacyConsent(undefined) && needsPrivacyConsent("2020-01-01"));
  check("only the checkbox's exact value counts as agreeing", agreedToPrivacy(PRIVACY_FIELD_VALUE) && !agreedToPrivacy("on") && !agreedToPrivacy("") && !agreedToPrivacy(null) && !agreedToPrivacy(true));

  console.log("\nPhone storage cleared after deleting");
  const me = "11111111-2222-3333-4444-555555555555";
  const other = "99999999-8888-7777-6666-555555555555";
  const keys = [
    `klows.cart.v1.${me}`,
    `klows.sound.v1.${me}`,
    `klows.cart.v1.${other}`,
    "klows.location.v1",
    "klows.when.v1",
    "klows.browse.v1",
    "something.else",
  ];
  const cleared = klowsStorageKeys(keys, me);
  check("this account's cart and sound setting", cleared.includes(`klows.cart.v1.${me}`) && cleared.includes(`klows.sound.v1.${me}`));
  check("the phone-wide location, time and filters", ["klows.location.v1", "klows.when.v1", "klows.browse.v1"].every((k) => cleared.includes(k)));
  check("another account's cart and non-Klows keys stay", !cleared.includes(`klows.cart.v1.${other}`) && !cleared.includes("something.else"));

  console.log("\nMessages");
  const codes = ["ACTIVE_ORDERS", "WRONG_PASSWORD", "PASSWORD_REQUIRED", "CANNOT_DELETE_ADMIN", "USER_NOT_FOUND", "NOT_FINISHED"];
  const generic = deleteAccountMessage("SOMETHING_ELSE");
  check("every error code has its own message", codes.every((c) => deleteAccountMessage(c) !== generic) && new Set(codes.map(deleteAccountMessage)).size === codes.length);
  check("active orders: finish or cancel them first", /Finish or cancel/.test(deleteAccountMessage("ACTIVE_ORDERS")));
  check(
    "active statuses = every status before completed/declined/cancelled",
    [...ACTIVE_ORDER_STATUSES].sort().join() === ["accepted", "out_for_delivery", "pending", "preparing", "ready_for_pickup"].join(),
  );
}

// ---------------------------------------------------------------------------
// Part 2: database tests
// ---------------------------------------------------------------------------

// "Deleted user" profiles made here (their login is gone, so deleteTestUsers() can't find them).
const leftoverProfiles = new Set<string>();
const testStoreIds: string[] = [];
const photoFolders = new Set<string>();

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
      }
    }
    if (data.users.length < 1000) break;
  }
  // Leftover "Deleted user" profiles: removing them removes their stores, orders, etc.
  for (const id of leftoverProfiles) {
    must(await admin.from("profiles").delete().eq("id", id), "remove a leftover profile");
  }
  for (const folder of photoFolders) {
    const { data } = await admin.storage.from(PHOTO_BUCKET_NAME).list(folder);
    if (data?.length) await admin.storage.from(PHOTO_BUCKET_NAME).remove(data.map((f) => `${folder}/${f.name}`));
  }
}

type TestUser = { id: string; email: string; client: SupabaseClient };

// Makes an account with the same sign-up data the app sends (role, name, phone,
// privacy_version), so the real sign-up trigger saves the consent. Step 20: through the
// admin API (email already confirmed), because with CAPTCHA and email confirmation on a
// script can't use the public sign-up, and no email is sent to a .test address.
async function signUp(name: string, role: "customer" | "vendor", meta: Record<string, unknown> = { privacy_version: PRIVACY_VERSION }): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const client = newClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Priv ${name[0].toUpperCase()}${name.slice(1)}`, phone: "0900 333 4444", ...meta },
  });
  if (error || !data.user) throw new Error(`sign up ${email}: ${error?.message}`);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, email, client };
}

// A time zone where it is mid-day now, so "today" and the opening hours can't change mid-run.
function midDayZone(): string {
  const zones = [
    "Asia/Manila", "Asia/Tokyo", "Asia/Bangkok", "Asia/Kolkata", "Asia/Dubai", "Europe/Berlin", "Europe/London",
    "America/Sao_Paulo", "America/New_York", "America/Chicago", "America/Los_Angeles", "Pacific/Honolulu",
    "Pacific/Auckland", "Australia/Sydney",
  ];
  for (const zone of zones) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date()));
    if (hour >= 9 && hour < 16) return zone;
  }
  return "Asia/Manila";
}

async function makeStore(owner: TestUser, name: string, spot: { lat: number; lng: number }, tz: string) {
  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: owner.id,
        name,
        tagline: "Home cooking",
        description: "Test store",
        area: "Test area",
        pickup_address: "12 Test Street",
        contact_phone: "0900 555 6666",
        country_code: "PH",
        timezone: tz,
        location: `SRID=4326;POINT(${spot.lng} ${spot.lat})`,
        offers_pickup: true,
        offers_delivery: true,
        delivery_radius_km: 5,
        prep_minutes: 10,
        is_open: true,
        daily_capacity: 50,
      })
      .select("id")
      .single(),
    `insert ${name}`,
  );
  testStoreIds.push(store.id);
  must(
    await admin.from("operating_hours").insert([0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: store.id, day_of_week: d, opens: "00:00", closes: "23:59" }))),
    "insert hours",
  );
  const product = must(
    await admin
      .from("products")
      .insert({ vendor_id: store.id, name: "Adobo rice", price: 120, category: "rice", emoji: "🍛", is_available: true })
      .select("id")
      .single(),
    "insert product",
  );
  return { storeId: store.id as string, productId: product.id as string };
}

async function placeOrder(who: TestUser, storeId: string, productId: string, extra: Record<string, unknown> = {}) {
  return who.client.rpc("place_order", {
    p_vendor_id: storeId,
    p_fulfillment: "pickup",
    p_items: [{ product_id: productId, qty: 2 }],
    p_note: "Less salt please",
    ...extra,
  });
}

async function step(who: TestUser, orderId: number, status: string) {
  must(await who.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: status, p_reason: null }), `set ${status}`);
}

async function complete(vendor: TestUser, orderId: number, delivery = false) {
  for (const s of ["accepted", "preparing", delivery ? "out_for_delivery" : "ready_for_pickup", "completed"]) await step(vendor, orderId, s);
}

async function send(who: TestUser, orderId: number, body: string) {
  const r = await who.client.rpc("send_message", { p_order_id: orderId, p_body: body });
  await sleep(1100); // one message per second per person per order
  return r;
}

// Step 20: like the app (createPasswordCheckClient), the password is checked with the secret
// key, which Supabase Auth's CAPTCHA doesn't apply to.
const checkClient = () => createClient(url!, secretKey!, noSession);
const deleteAccount = (who: TestUser, password: unknown) => deleteAccountWith(who.client, admin, checkClient, who.id, password);

async function profile(id: string) {
  return (await admin.from("profiles").select("full_name, phone, address, deleted_at, privacy_consent_at, privacy_version").eq("id", id).maybeSingle()).data;
}

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed
  const tz = midDayZone();
  console.log(`\n(stores use ${tz}, where it is mid-day now)`);

  console.log("\nConsent at sign-up");
  const juan = await signUp("juan", "customer");
  const p0 = await profile(juan.id);
  check("sign-up with the notice version saves it and the consent time", p0?.privacy_version === PRIVACY_VERSION && !!p0?.privacy_consent_at, p0);
  const noConsent = await signUp("noconsent", "customer", {});
  const p1 = await profile(noConsent.id);
  check("sign-up without it saves no consent", p1?.privacy_version === null && p1?.privacy_consent_at === null, p1);
  const badConsent = await signUp("badconsent", "customer", { privacy_version: "yes please" });
  const p2 = await profile(badConsent.id);
  check("a made-up version is not saved", p2?.privacy_version === null && p2?.privacy_consent_at === null, p2);
  const { data: forged } = await noConsent.client.from("profiles").update({ privacy_version: PRIVACY_VERSION }).eq("id", noConsent.id).select("id");
  check("users can't write the consent columns themselves", !(forged?.length) && (await profile(noConsent.id))?.privacy_version === null);
  check("accept_privacy_notice() saves it for the caller", code(await noConsent.client.rpc("accept_privacy_notice", { p_version: PRIVACY_VERSION })) === "ok" && (await profile(noConsent.id))?.privacy_version === PRIVACY_VERSION);

  const vendor = await signUp("vendor", "vendor");
  const maria = await signUp("maria", "customer");
  const { storeId, productId } = await makeStore(vendor, "Privacy Test Kitchen", SPOT, tz);

  console.log("\nOnly the server can run delete_account()");
  for (const [who, c] of [["a customer", juan.client], ["a vendor", vendor.client], ["a logged-out caller", newClient()]] as const) {
    const r = await c.rpc("delete_account", { p_user_id: juan.id });
    check(`${who} can't call it`, !!r.error && r.error.message !== "ACTIVE_ORDERS", r.error);
  }
  check("...and nothing changed", (await profile(juan.id))?.deleted_at === null);

  console.log("\nRefused: wrong password, active orders");
  check("no password", (await deleteAccount(juan, "")).ok === false);
  const wrong = await deleteAccount(juan, "not-the-password");
  check("wrong password -> WRONG_PASSWORD", !wrong.ok && wrong.code === "WRONG_PASSWORD", wrong);
  check("...and nothing changed", (await profile(juan.id))?.full_name === "Priv Juan");

  const first = await placeOrder(juan, storeId, productId);
  check("Juan places a real order", !first.error && typeof first.data === "number", first.error);
  const orderId = Number(first.data);
  for (const status of ["pending", "accepted", "preparing", "ready_for_pickup"]) {
    if (status !== "pending") await step(vendor, orderId, status);
    const r = await deleteAccount(juan, PASSWORD);
    check(`customer with a ${status} order -> ACTIVE_ORDERS`, !r.ok && r.code === "ACTIVE_ORDERS", r);
    const v = await deleteAccount(vendor, PASSWORD);
    check(`vendor with a ${status} order -> ACTIVE_ORDERS`, !v.ok && v.code === "ACTIVE_ORDERS", v);
  }
  check("...and nothing changed", (await profile(juan.id))?.deleted_at === null && (await profile(vendor.id))?.deleted_at === null);

  console.log("\nA customer completes orders, then deletes the account (Done when)");
  check("Juan chats with the store", code(await send(juan, orderId, "Hi, this is Juan, my number is 0917 123 4567")) === "ok");
  check("the store answers", code(await send(vendor, orderId, "Ready for pickup")) === "ok");
  await step(vendor, orderId, "completed");
  const review = await juan.client.rpc("submit_review", { p_order_id: orderId, p_rating: 4, p_comment: "Tasty, ask for Juan at the gate" });
  check("Juan reviews the order", !review.error, review.error);
  const reviewId = Number(review.data);
  check("the store replies", code(await vendor.client.rpc("reply_to_review", { p_review_id: reviewId, p_reply: "Thank you Juan!" })) === "ok");
  // A delivery order to a real spot near the store.
  const del = await placeOrder(juan, storeId, productId, {
    p_fulfillment: "delivery",
    p_delivery_address: "Blk 1 Lot 2, Juan's house",
    p_delivery_lat: SPOT.lat + 0.005,
    p_delivery_lng: SPOT.lng,
    p_delivery_source: "gps",
  });
  check("Juan places a delivery order", !del.error, del.error);
  const deliveryId = Number(del.data);
  await complete(vendor, deliveryId, true);
  check("Juan saves the store as a favorite", code(await juan.client.from("favorites").insert({ vendor_id: storeId })) === "ok");
  const before = await vendor.client.rpc("vendor_orders", { p_order_id: deliveryId });
  check("before: the store sees Juan's name, phone and address", before.data?.[0]?.customer_name === "Priv Juan" && !!before.data?.[0]?.customer_phone && !!before.data?.[0]?.delivery_address, before.data?.[0]);
  const vendorNotes = must(await admin.from("notifications").select("id, kind, title, body").eq("user_id", vendor.id), "vendor notifications");
  check("before: the store's notifications name \"Priv J.\"", vendorNotes.some((n) => `${n.title} ${n.body}`.includes("Priv J.")), vendorNotes);
  check("before: Juan has notifications", (must(await admin.from("notifications").select("id").eq("user_id", juan.id), "juan notes")).length > 0);

  const deleted = await deleteAccount(juan, PASSWORD);
  check("Juan deletes his account (password checked, no active orders)", deleted.ok && deleted.role === "customer", deleted);
  leftoverProfiles.add(juan.id);

  const after = await profile(juan.id);
  check("the profile is a \"Deleted user\" with no phone or address", after?.full_name === "Deleted user" && after?.phone === null && after?.address === null && !!after?.deleted_at, after);
  const { data: login } = await admin.auth.admin.getUserById(juan.id);
  check("the login is gone", !login?.user);
  const again = await testSignIn(newClient(), { email: juan.email, password: PASSWORD });
  check("logging in no longer works", !!again.error, again.error?.code);

  const seen = await vendor.client.rpc("vendor_orders", { p_order_id: orderId });
  const o = seen.data?.[0];
  check("the vendor still sees the order from \"Deleted user\"", o?.customer_name === "Deleted user" && o?.status === "completed", o);
  check("...with the items and total kept", o?.items?.[0]?.name === "Adobo rice" && o?.items?.[0]?.qty === 2 && Number(o?.total) === 240, o);
  check("...and no phone or note", o?.customer_phone === null && o?.note === null, o);
  const seenDel = (await vendor.client.rpc("vendor_orders", { p_order_id: deliveryId })).data?.[0];
  check("the delivery order: no address, no spot, no distance", seenDel?.customer_name === "Deleted user" && seenDel?.delivery_address === null && seenDel?.delivery_lat === null && seenDel?.delivery_distance_m === null, seenDel);
  const raw = must(await admin.from("orders").select("delivery_address, delivery_location, note, anonymized_at, status").eq("customer_id", juan.id), "orders");
  check("every one of Juan's orders lost its address, spot and note", raw.length === 2 && raw.every((r) => r.delivery_address === null && r.delivery_location === null && r.note === null && !!r.anonymized_at), raw);

  const rev = must(await vendor.client.from("reviews").select(REVIEW_COLUMNS).eq("id", reviewId).single(), "review");
  check("the review keeps its stars, shown as \"Deleted user\", without the comment", rev.rating === 4 && rev.reviewer_name === "Deleted user" && rev.comment === null, rev);
  check("the store's reply stays (it's the store's)", rev.vendor_reply === "Thank you Juan!", rev.vendor_reply);
  const msgs = must(await vendor.client.from("messages").select("sender_id, body").eq("order_id", orderId).order("id"), "messages");
  check("Juan's message says \"Message removed\"; the store's stays", msgs.length === 2 && msgs[0].body === "Message removed" && msgs[1].body === "Ready for pickup", msgs);
  check("Juan's favorites are gone", (must(await admin.from("favorites").select("vendor_id").eq("customer_id", juan.id), "favs")).length === 0);
  check("Juan's own notifications are gone", (must(await admin.from("notifications").select("id").eq("user_id", juan.id), "notes")).length === 0);
  const notesAfter = must(await admin.from("notifications").select("kind, title, body").eq("user_id", vendor.id), "vendor notifications");
  check("the store's notifications no longer name him", notesAfter.length === vendorNotes.length && notesAfter.every((n) => !`${n.title} ${n.body}`.includes("Priv J.")) && notesAfter.some((n) => `${n.title} ${n.body}`.includes("Deleted user")), notesAfter);
  check("...nor quote his chat message or review comment", notesAfter.every((n) => !`${n.title} ${n.body}`.includes("0917") && !n.body.includes("ask for Juan")), notesAfter);

  console.log("\nThe deleted account's leftover login token");
  const order2 = await placeOrder(juan, storeId, productId);
  check("can't place an order", !!order2.error, order2.error?.message);
  const msg2 = await juan.client.rpc("send_message", { p_order_id: orderId, p_body: "still here?" });
  check("can't send a message", !!msg2.error, msg2.error?.message);
  const prof2 = await juan.client.from("profiles").update({ full_name: "Juan Again" }).eq("id", juan.id).select("id");
  check("can't edit the profile", !prof2.data?.length && (await profile(juan.id))?.full_name === "Deleted user", prof2.error);
  const rep2 = await juan.client.rpc("submit_report", { p_target_type: "store", p_target_id: storeId, p_reason: "Spam", p_note: null });
  check("can't send a report", !!rep2.error, rep2.error?.message);
  const acc2 = await juan.client.rpc("accept_privacy_notice", { p_version: PRIVACY_VERSION });
  check("can't accept the notice again", acc2.error?.message === "ACCOUNT_NOT_FOUND", acc2.error);
  check("the store can still write in the open chat", code(await send(vendor, orderId, "Thanks for ordering")) === "ok");
  check("...but the deleted account gets no notification", (must(await admin.from("notifications").select("id").eq("user_id", juan.id), "notes")).length === 0);
  const twice = await admin.rpc("delete_account", { p_user_id: juan.id });
  check("running delete_account() again is harmless", !twice.error && twice.data === "customer", twice.error);

  console.log("\nA vendor deletes the account (store, food, photos)");
  const photo = await vendor.client.storage.from(PHOTO_BUCKET_NAME).upload(`${vendor.id}/test.jpg`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: "image/jpeg" });
  photoFolders.add(vendor.id);
  check("the vendor has a product photo (setup)", !photo.error, photo.error);
  const mariaOrder = Number(must(await placeOrder(maria, storeId, productId), "maria orders"));
  check("Maria chats", code(await send(maria, mariaOrder, "Hello!")) === "ok");
  check("the store answers Maria", code(await send(vendor, mariaOrder, "Hi Maria, we are at 12 Test Street")) === "ok");
  await complete(vendor, mariaOrder);
  const mReview = Number(must(await maria.client.rpc("submit_review", { p_order_id: mariaOrder, p_rating: 5, p_comment: "Great" }), "maria review"));
  check("the store replies to Maria", code(await vendor.client.rpc("reply_to_review", { p_review_id: mReview, p_reply: "Salamat, see you at our house" })) === "ok");
  check("Maria saves the store as a favorite", code(await maria.client.from("favorites").insert({ vendor_id: storeId })) === "ok");
  const listed = await maria.client.rpc("nearby_vendors", { lat: SPOT.lat, lng: SPOT.lng, radius_m: 5000 });
  check("before: the store is on Maria's map", (listed.data ?? []).some((v: { id: string }) => v.id === storeId), listed.error);

  const vDeleted = await deleteAccount(vendor, PASSWORD);
  check("the vendor deletes the account", vDeleted.ok && vDeleted.role === "vendor", vDeleted);
  leftoverProfiles.add(vendor.id);
  const { data: vLogin } = await admin.auth.admin.getUserById(vendor.id);
  check("the vendor's login is gone", !vLogin?.user);
  const files = await admin.storage.from(PHOTO_BUCKET_NAME).list(vendor.id);
  check("the vendor's photos are gone", !files.error && (files.data ?? []).length === 0, files.data);

  const gone = await maria.client.rpc("nearby_vendors", { lat: SPOT.lat, lng: SPOT.lng, radius_m: 5000 });
  check("the store is off the map and lists", !gone.error && !(gone.data ?? []).some((v: { id: string }) => v.id === storeId), gone.error);
  const gv = await maria.client.rpc("get_vendor", { p_vendor_id: storeId });
  check("its storefront isn't available", !gv.error && (gv.data ?? []).length === 0, gv.data);
  const mFav = await maria.client.rpc("my_favorites", { lat: SPOT.lat, lng: SPOT.lng });
  check("it's out of Maria's favorites", !(mFav.data ?? []).some((v: { id: string }) => v.id === storeId), mFav.error);
  check("favorites rows for it are deleted", (must(await admin.from("favorites").select("customer_id").eq("vendor_id", storeId), "favs")).length === 0);
  const refuse = await placeOrder(maria, storeId, productId);
  check("place_order() refuses it", !!refuse.error, refuse.error?.message);
  const store = must(await admin.from("vendors").select("name, deleted_at, is_open, location, public_location, pickup_address, contact_phone, tagline, description, area").eq("id", storeId).single(), "store");
  check("the store keeps only its name", store.name === "Privacy Test Kitchen" && !!store.deleted_at && !store.is_open && store.location === null && store.public_location === null && store.pickup_address === null && store.contact_phone === null && store.tagline === null && store.description === null && store.area === null, store);
  check("its food and hours are deleted", (must(await admin.from("products").select("id").eq("vendor_id", storeId), "p")).length === 0 && (must(await admin.from("operating_hours").select("id").eq("vendor_id", storeId), "h")).length === 0);
  const mine = await maria.client.rpc("customer_orders", { p_order_id: mariaOrder });
  const mo = mine.data?.[0];
  check("Maria still sees her order with the store's name", mo?.vendor_name === "Privacy Test Kitchen" && mo?.status === "completed" && mo?.items?.[0]?.name === "Adobo rice", mo ?? mine.error);
  check("...but no pickup address", mo?.pickup_address === null, mo?.pickup_address);
  const mRev = must(await maria.client.from("reviews").select(REVIEW_COLUMNS).eq("id", mReview).single(), "maria review");
  check("Maria's review stays; the store's reply is removed", mRev.rating === 5 && mRev.comment === "Great" && mRev.vendor_reply === null, mRev);
  const mMsgs = must(await maria.client.from("messages").select("sender_id, body").eq("order_id", mariaOrder).order("id"), "maria messages");
  check("the store's message says \"Message removed\"; Maria's stays", mMsgs.length === 2 && mMsgs[0].body === "Hello!" && mMsgs[1].body === "Message removed", mMsgs);
  const mNotes = must(await admin.from("notifications").select("kind, body").eq("user_id", maria.id), "maria notes");
  check("Maria's notifications don't quote the store's message or reply", mNotes.every((n) => !n.body.includes("Test Street") && !n.body.includes("our house")), mNotes);

  console.log("\nAdmins, retries and scripts");
  const boss = await signUp("boss", "customer");
  must(await admin.from("profiles").update({ role: "admin" }).eq("id", boss.id), "promote");
  const bossDel = await admin.rpc("delete_account", { p_user_id: boss.id });
  check("an admin can't be deleted", bossDel.error?.message === "CANNOT_DELETE_ADMIN", bossDel.error);
  const nobody = await admin.rpc("delete_account", { p_user_id: crypto.randomUUID() });
  check("an unknown account -> USER_NOT_FOUND", nobody.error?.message === "USER_NOT_FOUND", nobody.error);

  const scripted = await signUp("scripted", "vendor");
  const { storeId: sStore } = await makeStore(scripted, "Scripted Kitchen", OTHER_SPOT, tz);
  const delScripted = await admin.auth.admin.deleteUser(scripted.id);
  if (delScripted.error) throw new Error(`delete the scripted login: ${delScripted.error.message}`);
  const sProfile = await profile(scripted.id);
  const sVendor = await admin.from("vendors").select("id").eq("id", sStore);
  check("a script deleting a normal login still removes its profile and store", sProfile === null && (sVendor.data ?? []).length === 0, { sProfile, sVendor: sVendor.data });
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
        const { count: left } = await admin.from("profiles").select("id", { count: "exact", head: true }).in("id", [...leftoverProfiles]);
        check("cleanup: the test stores and \"Deleted user\" profiles are gone", count === 0 && (left ?? 0) === 0, { count, left });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
