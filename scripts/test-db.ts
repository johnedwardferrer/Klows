// Database rules test. Run with: npm run test:db
// Creates throwaway users (@klows-dbtest.test), checks RLS and the order functions,
// then deletes everything it made. Uses SUPABASE_SECRET_KEY only for setup and cleanup;
// every check runs as a normal logged-in user with the publishable key.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-dbtest.test";
const PASSWORD = `Test-${crypto.randomUUID()}`;
const TZ = "Asia/Manila";
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

const admin = createClient(url, secretKey, noSession);

const BUCKET = "product-photos";
const uploadedPhotos: string[] = []; // removed in cleanup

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

// Passes when the call failed with the expected error code.
function expectCode(name: string, result: { error: { message: string } | null }, code: string) {
  check(name, result.error?.message === code, result.error?.message ?? "no error");
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as NonNullable<T>;
}

// Day of week (0 = Sunday) right now in the given time zone.
function localDayOfWeek(timeZone: string): number {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(new Date());
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(day);
}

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
}

type TestUser = { id: string; client: SupabaseClient };

async function makeUser(name: string, role: "customer" | "vendor", phone: string): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: name, phone },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  await client.realtime.setAuth(signIn.data.session.access_token);
  return { id: created.data.user.id, client };
}

async function insertVendor(ownerId: string, name: string, extra: Record<string, unknown> = {}) {
  const vendor = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: ownerId,
        name,
        country_code: "PH",
        timezone: TZ,
        location: "SRID=4326;POINT(120.9289 14.3894)",
        pickup_address: "Secret pickup address 1",
        contact_phone: "0900 000 0000",
        offers_pickup: true,
        offers_delivery: true,
        delivery_fee: 30,
        min_order: 100,
        is_open: true,
        daily_capacity: 2,
        ...extra,
      })
      .select("id")
      .single(),
    "insert vendor",
  );
  await setAllDayHours(vendor.id);
  return vendor.id as string;
}

async function setAllDayHours(vendorId: string, days = [0, 1, 2, 3, 4, 5, 6]) {
  must(await admin.from("operating_hours").delete().eq("vendor_id", vendorId), "clear hours");
  must(
    await admin
      .from("operating_hours")
      .insert(days.map((d) => ({ vendor_id: vendorId, day_of_week: d, opens: "00:00", closes: "23:59:59" }))),
    "insert hours",
  );
}

async function insertProduct(vendorId: string, name: string, price: number, isAvailable = true) {
  const product = must(
    await admin
      .from("products")
      .insert({ vendor_id: vendorId, name, price, category: "rice", is_available: isAvailable })
      .select("id")
      .single(),
    "insert product",
  );
  return product.id as string;
}

async function main() {
  console.log("Cleaning up old test users...");
  await deleteTestUsers();

  console.log("Creating test users, stores and products...");
  const custA = await makeUser("customer-a", "customer", "0900 111 1111");
  const custB = await makeUser("customer-b", "customer", "0900 222 2222");
  const vendA = await makeUser("vendor-a", "vendor", "0900 333 3333");
  const vendB = await makeUser("vendor-b", "vendor", "0900 444 4444");

  const storeA = await insertVendor(vendA.id, "Test Store A");
  const storeB = await insertVendor(vendB.id, "Test Store B");
  const rice = await insertProduct(storeA, "Rice meal", 100);
  const soldOut = await insertProduct(storeA, "Sold out item", 100, false);
  const cheap = await insertProduct(storeA, "Small snack", 40);
  const otherStoreItem = await insertProduct(storeB, "Other store item", 150);

  console.log("\nProfiles");
  const profiles = must(
    await admin.from("profiles").select("id, role, phone").in("id", [custA.id, vendA.id]),
    "read profiles",
  );
  const roleOf = (id: string) => profiles.find((p) => p.id === id)?.role;
  check("sign-up trigger creates a customer profile", roleOf(custA.id) === "customer");
  check("sign-up trigger creates a vendor profile", roleOf(vendA.id) === "vendor");
  const roleChange = await custA.client.from("profiles").update({ role: "vendor" }).eq("id", custA.id);
  check("a customer cannot change their own role", roleChange.error !== null);
  const otherProfile = await custB.client.from("profiles").select("id").eq("id", custA.id);
  check("a customer cannot read another user's profile", (otherProfile.data ?? []).length === 0);

  console.log("\nVendor privacy");
  const exactLocation = await custA.client.from("vendors").select("location").eq("id", storeA);
  check("customers cannot read a vendor's exact location", exactLocation.error !== null);
  const pickupAddress = await custA.client.from("vendors").select("pickup_address").eq("id", storeA);
  check("customers cannot read a vendor's pickup address", pickupAddress.error !== null);
  const nearby = await custA.client.rpc("nearby_vendors", { lat: 14.39, lng: 120.93 });
  check(
    "nearby_vendors finds the test stores",
    !nearby.error && nearby.data.some((v: { id: string }) => v.id === storeA),
    nearby.error?.message,
  );

  console.log("\nVendor writes");
  const ownProduct = await vendA.client
    .from("products")
    .insert({ vendor_id: storeA, name: "Vendor-made item", price: 120, category: "drinks" });
  check("a vendor can add a product to their own store", !ownProduct.error, ownProduct.error?.message);
  const foreignProduct = await vendA.client
    .from("products")
    .insert({ vendor_id: storeB, name: "Sneaky item", price: 1, category: "drinks" });
  check("a vendor cannot add a product to another store", foreignProduct.error !== null);
  const customerProduct = await custA.client
    .from("products")
    .insert({ vendor_id: storeA, name: "Customer item", price: 1, category: "drinks" });
  check("a customer cannot add products", customerProduct.error !== null);
  await vendA.client.from("products").update({ price: 1 }).eq("id", otherStoreItem);
  const otherPrice = must(await admin.from("products").select("price").eq("id", otherStoreItem).single(), "read price");
  check("a vendor cannot change another store's product", otherPrice.price === 150, otherPrice);
  await vendA.client.from("products").delete().eq("id", otherStoreItem);
  const stillThere = must(await admin.from("products").select("id").eq("id", otherStoreItem), "read product");
  check("a vendor cannot delete another store's product", stillThere.length === 1);
  const ownHours = await vendA.client
    .from("operating_hours")
    .update({ opens: "00:00" })
    .eq("vendor_id", storeA)
    .select("id");
  check("a vendor can edit their own hours", !ownHours.error && ownHours.data.length === 7, ownHours.error?.message);
  const foreignHours = await vendA.client
    .from("operating_hours")
    .insert({ vendor_id: storeB, day_of_week: 1, opens: "08:00", closes: "09:00" });
  check("a vendor cannot add hours to another store", foreignHours.error !== null);
  const ownStore = await vendA.client.from("vendors").update({ tagline: "Updated" }).eq("id", storeA).select("id");
  check("a vendor can edit their own store", !ownStore.error && ownStore.data.length === 1, ownStore.error?.message);
  await vendA.client.from("vendors").update({ is_open: false }).eq("id", storeB);
  const storeBOpen = must(await admin.from("vendors").select("is_open").eq("id", storeB).single(), "read store B");
  check("a vendor cannot edit another store", storeBOpen.is_open === true);
  const stolenStore = await vendA.client.from("vendors").update({ owner_id: vendB.id }).eq("id", storeA);
  check("a vendor cannot change a store's owner", stolenStore.error !== null);
  const customerStore = await custA.client.from("vendors").insert({
    owner_id: custA.id,
    name: "Customer store",
    country_code: "PH",
    timezone: TZ,
    location: "SRID=4326;POINT(120.9 14.3)",
  });
  check("a customer account cannot create a store", customerStore.error !== null);
  const myStore = must(await vendA.client.rpc("get_my_vendor"), "get_my_vendor");
  check(
    "get_my_vendor returns the vendor's own exact location and pickup address",
    myStore.length === 1 && myStore[0].pickup_address === "Secret pickup address 1" && myStore[0].lat === 14.3894,
    myStore[0],
  );

  console.log("\nProduct photo storage");
  // 1x1 transparent PNG
  const png = Uint8Array.from(
    atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
    (c) => c.charCodeAt(0),
  );
  const ownPath = `${vendA.id}/test.png`;
  uploadedPhotos.push(ownPath);
  const ownUpload = await vendA.client.storage.from(BUCKET).upload(ownPath, png, { contentType: "image/png" });
  check("a vendor can upload to their own folder", !ownUpload.error, ownUpload.error?.message);
  const publicUrl = vendA.client.storage.from(BUCKET).getPublicUrl(ownPath).data.publicUrl;
  const fetched = await fetch(publicUrl);
  check("product photos are publicly readable", fetched.ok, fetched.status);
  const replaced = await vendA.client.storage.from(BUCKET).upload(ownPath, png, { contentType: "image/png", upsert: true });
  check("a vendor can replace their own photo", !replaced.error, replaced.error?.message);
  uploadedPhotos.push(`${vendB.id}/sneaky.png`);
  const foreignUpload = await vendA.client.storage
    .from(BUCKET)
    .upload(`${vendB.id}/sneaky.png`, png, { contentType: "image/png" });
  check("a vendor cannot upload to another vendor's folder", foreignUpload.error !== null);
  uploadedPhotos.push(`${custA.id}/me.png`);
  const customerUpload = await custA.client.storage
    .from(BUCKET)
    .upload(`${custA.id}/me.png`, png, { contentType: "image/png" });
  check("a customer cannot upload product photos", customerUpload.error !== null);
  uploadedPhotos.push(`${vendA.id}/notes.txt`);
  const textUpload = await vendA.client.storage
    .from(BUCKET)
    .upload(`${vendA.id}/notes.txt`, new TextEncoder().encode("hi"), { contentType: "text/plain" });
  check("non-image files are rejected", textUpload.error !== null);
  const foreignDelete = await vendB.client.storage.from(BUCKET).remove([ownPath]);
  const afterDelete = await fetch(`${publicUrl}?t=${Date.now()}`);
  check(
    "a vendor cannot delete another vendor's photo",
    (foreignDelete.data ?? []).length === 0 && afterDelete.ok,
    foreignDelete,
  );

  // Vendor A listens for new orders before any are placed.
  // "SUBSCRIBED" arrives before the server is listening to Postgres; wait for the server's
  // own "Subscribed to PostgreSQL" system message, or the first inserts can be missed.
  const realtimeInserts: Record<string, unknown>[] = [];
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    setTimeout(() => reject(new Error("Realtime did not connect in 15 s")), 15000);
  });
  const channel = vendA.client
    .channel("test-orders")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
      realtimeInserts.push(payload.new as Record<string, unknown>);
    })
    .on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === "postgres_changes" && payload.status === "ok") resolveReady();
    })
    .subscribe();
  await ready;

  console.log("\nPlacing orders");
  const pickupOrder = await custA.client.rpc("place_order", {
    p_vendor_id: storeA,
    p_fulfillment: "pickup",
    p_items: [{ product_id: rice, qty: 1 }, { product_id: rice, qty: 1 }],
  });
  check("a valid pickup order succeeds", !pickupOrder.error, pickupOrder.error?.message);
  const order1 = pickupOrder.data as number;

  const deliveryOrder = await custA.client.rpc("place_order", {
    p_vendor_id: storeA,
    p_fulfillment: "delivery",
    p_items: [{ product_id: rice, qty: 1 }],
    p_delivery_address: "Secret delivery address 9",
    p_note: "Extra sauce",
    // Step 16: a real spot (a pin) inside the store's 3 km delivery area.
    p_delivery_lat: 14.3904,
    p_delivery_lng: 120.9289,
    p_delivery_source: "pin",
  });
  check("a valid delivery order succeeds", !deliveryOrder.error, deliveryOrder.error?.message);
  const order2 = deliveryOrder.data as number;

  const mine = must(await custA.client.rpc("customer_orders", { p_order_id: order1 }), "customer_orders");
  check(
    "prices come from the database (2 x 100 = 200)",
    mine[0]?.subtotal === 200 && mine[0]?.total === 200 && mine[0]?.items[0]?.qty === 2,
    mine[0],
  );
  check("pickup address is hidden before the vendor accepts", mine[0]?.pickup_address === null);
  const mine2 = must(await custA.client.rpc("customer_orders", { p_order_id: order2 }), "customer_orders");
  check("delivery fee is added (100 + 30 = 130)", mine2[0]?.total === 130, mine2[0]);

  const directInsert = await custA.client.from("orders").insert({
    customer_id: custA.id,
    vendor_id: storeA,
    fulfillment: "pickup",
    subtotal: 1,
    total: 1,
  });
  check("a customer cannot insert into orders directly", directInsert.error !== null);
  const directUpdate = await custA.client.from("orders").update({ status: "completed" }).eq("id", order1);
  check("a customer cannot update orders directly", directUpdate.error !== null);

  console.log("\nOther customer");
  const otherRead = await custB.client.from("orders").select("id").eq("id", order1);
  check("customer B cannot read customer A's order", !otherRead.error && otherRead.data.length === 0);
  const otherRpc = await custB.client.rpc("customer_orders", { p_order_id: order1 });
  check("customer B gets nothing from customer_orders()", !otherRpc.error && otherRpc.data.length === 0);
  const otherItems = await custB.client.from("order_items").select("id").eq("order_id", order1);
  check("customer B cannot read customer A's order items", !otherItems.error && otherItems.data.length === 0);
  const otherHistory = await custB.client.from("order_status_history").select("id").eq("order_id", order1);
  check("customer B cannot read customer A's order history", !otherHistory.error && otherHistory.data.length === 0);
  expectCode(
    "customer B cannot cancel customer A's order",
    await custB.client.rpc("update_order_status", { p_order_id: order1, p_new_status: "cancelled" }),
    "ORDER_NOT_FOUND",
  );

  console.log("\nVendor view");
  const otherVendor = must(await vendB.client.rpc("vendor_orders"), "vendor_orders B");
  check("vendor B does not see vendor A's orders", otherVendor.length === 0);
  expectCode(
    "vendor B cannot accept vendor A's order",
    await vendB.client.rpc("update_order_status", { p_order_id: order1, p_new_status: "accepted" }),
    "ORDER_NOT_FOUND",
  );
  const hiddenAddress = await vendA.client.from("orders").select("delivery_address").eq("id", order2);
  check("vendors cannot select delivery_address from the table", hiddenAddress.error !== null);
  const before = must(await vendA.client.rpc("vendor_orders", { p_order_id: order2 }), "vendor_orders");
  check(
    "before accepting: customer phone and address are hidden",
    before[0]?.customer_phone === null && before[0]?.delivery_address === null && before[0]?.customer_name === "customer-a",
    before[0],
  );
  const accept = await vendA.client.rpc("update_order_status", { p_order_id: order2, p_new_status: "accepted" });
  check("vendor accepts a pending order", !accept.error, accept.error?.message);
  const after = must(await vendA.client.rpc("vendor_orders", { p_order_id: order2 }), "vendor_orders");
  check(
    "after accepting: customer phone and address are shown",
    after[0]?.customer_phone === "0900 111 1111" && after[0]?.delivery_address === "Secret delivery address 9",
    after[0],
  );
  const custAfter = must(await custA.client.rpc("customer_orders", { p_order_id: order2 }), "customer_orders");
  check("after accepting: the customer sees the pickup address", custAfter[0]?.pickup_address === "Secret pickup address 1");

  console.log("\nRealtime");
  for (let i = 0; i < 50 && realtimeInserts.length < 2; i++) await new Promise((r) => setTimeout(r, 200));
  check("vendor receives new orders over Realtime", realtimeInserts.length >= 2, realtimeInserts.length);
  check(
    "the Realtime message does not include delivery_address",
    realtimeInserts.length > 0 && realtimeInserts.every((row) => !("delivery_address" in row)),
    realtimeInserts,
  );
  await vendA.client.removeChannel(channel);

  console.log("\nInvalid status changes");
  const status = (who: TestUser, id: number, s: string, reason?: string) =>
    who.client.rpc("update_order_status", { p_order_id: id, p_new_status: s, p_reason: reason });
  expectCode("a customer cannot accept an order", await status(custA, order1, "accepted"), "INVALID_TRANSITION");
  expectCode("pending cannot jump to completed", await status(vendA, order1, "completed"), "INVALID_TRANSITION");
  expectCode("a vendor cannot cancel a pending order (must decline)", await status(vendA, order1, "cancelled", "Closed"), "INVALID_TRANSITION");
  expectCode("decline needs a reason", await status(vendA, order1, "declined"), "REASON_REQUIRED");
  expectCode("decline reason must be from the list", await status(vendA, order1, "declined", "Because"), "INVALID_REASON");
  expectCode("a customer cannot cancel after acceptance", await status(custA, order2, "cancelled"), "INVALID_TRANSITION");
  const preparing = await status(vendA, order2, "preparing");
  check("vendor moves accepted -> preparing", !preparing.error, preparing.error?.message);
  expectCode("a delivery order cannot be ready_for_pickup", await status(vendA, order2, "ready_for_pickup"), "INVALID_TRANSITION");

  console.log("\nCapacity (daily_capacity = 2, two orders today)");
  expectCode(
    "place_order fails when the store is full",
    await custB.client.rpc("place_order", {
      p_vendor_id: storeA,
      p_fulfillment: "pickup",
      p_items: [{ product_id: rice, qty: 1 }],
    }),
    "FULLY_BOOKED",
  );
  const decline = await status(vendA, order1, "declined", "No capacity left");
  check("vendor declines with a valid reason", !decline.error, decline.error?.message);
  const freed = await custB.client.rpc("place_order", {
    p_vendor_id: storeA,
    p_fulfillment: "pickup",
    p_items: [{ product_id: rice, qty: 1 }],
  });
  check("a declined order frees a slot", !freed.error, freed.error?.message);
  const history = must(
    await custA.client.from("order_status_history").select("status, reason").eq("order_id", order1).order("id"),
    "history",
  );
  check(
    "every change is recorded in order_status_history",
    history.map((h) => h.status).join(",") === "pending,declined" && history[1]?.reason === "No capacity left",
    history,
  );

  console.log("\nStore closed / outside hours / other order rules");
  must(await admin.from("vendors").update({ daily_capacity: 50 }).eq("id", storeA), "raise capacity");
  const order = (who: TestUser, extra: Record<string, unknown> = {}) =>
    who.client.rpc("place_order", {
      p_vendor_id: storeA,
      p_fulfillment: "pickup",
      p_items: [{ product_id: rice, qty: 1 }],
      ...extra,
    });

  must(await admin.from("vendors").update({ is_open: false }).eq("id", storeA), "close store");
  expectCode("place_order fails when the store is closed", await order(custA), "STORE_CLOSED");
  must(await admin.from("vendors").update({ is_open: true }).eq("id", storeA), "open store");

  const notToday = (localDayOfWeek(TZ) + 3) % 7;
  await setAllDayHours(storeA, [notToday]);
  expectCode("place_order fails outside today's hours", await order(custA), "OUTSIDE_HOURS");
  await setAllDayHours(storeA);

  expectCode("an unavailable product is rejected", await order(custA, { p_items: [{ product_id: soldOut, qty: 1 }] }), "PRODUCT_UNAVAILABLE");
  expectCode("another store's product is rejected", await order(custA, { p_items: [{ product_id: otherStoreItem, qty: 1 }] }), "PRODUCT_NOT_FOUND");
  expectCode("below the minimum order is rejected", await order(custA, { p_items: [{ product_id: cheap, qty: 1 }] }), "BELOW_MIN_ORDER");
  expectCode("delivery without an address is rejected", await order(custA, { p_fulfillment: "delivery" }), "ADDRESS_REQUIRED");
  expectCode("an empty cart is rejected", await order(custA, { p_items: [] }), "EMPTY_CART");
  expectCode("a bad quantity is rejected", await order(custA, { p_items: [{ product_id: rice, qty: 0 }] }), "INVALID_QTY");
  expectCode("a vendor account cannot place orders", await order(vendB), "NOT_CUSTOMER");
  must(await admin.from("vendors").update({ offers_delivery: false }).eq("id", storeA), "turn off delivery");
  expectCode(
    "delivery is rejected when the store does not deliver",
    await order(custA, { p_fulfillment: "delivery", p_delivery_address: "Somewhere" }),
    "DELIVERY_NOT_OFFERED",
  );

  console.log("\nConcurrent orders (vendor row lock)");
  const used = must(await vendA.client.rpc("get_my_vendor"), "get_my_vendor")[0].orders_today as number;
  must(await admin.from("vendors").update({ daily_capacity: used + 3 }).eq("id", storeA), "set capacity");
  const burst = await Promise.all(
    Array.from({ length: 8 }, (_, i) => order(i % 2 === 0 ? custA : custB)),
  );
  // Two customers place 4 orders each, and since Step 20 a customer may have at most 2
  // pending orders: when one customer's 3rd order arrives while a slot is still free, it is
  // refused with TOO_MANY_PENDING (checked after FULLY_BOOKED) and another order gets that
  // slot. Which happens depends on arrival order, so both refusals are accepted; what
  // matters is that exactly 3 get through and nothing else goes wrong.
  const ok = burst.filter((r) => !r.error).length;
  const refused = burst.filter((r) => r.error?.message === "FULLY_BOOKED" || r.error?.message === "TOO_MANY_PENDING").length;
  check(
    "8 simultaneous orders with 3 slots left: exactly 3 succeed, 5 are FULLY_BOOKED (or TOO_MANY_PENDING)",
    ok === 3 && refused === 5,
    burst.map((r) => r.error?.message ?? "ok"),
  );
}

main()
  .catch((error) => {
    failed++;
    console.error("\nTest run stopped:", error instanceof Error ? error.message : error);
  })
  .finally(async () => {
    try {
      if (uploadedPhotos.length > 0) await admin.storage.from(BUCKET).remove(uploadedPhotos);
      await deleteTestUsers();
    } catch (error) {
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
