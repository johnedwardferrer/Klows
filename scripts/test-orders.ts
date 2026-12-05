// Cart, checkout and order tracking test. Run with: npm run test:orders
//
// Part 1 (unit): the cart rules (src/lib/cart.ts: one cart per store, several stores) and the order texts, timeline and error
//   messages (src/lib/orders.ts).
// Part 2 (database): places real orders the way checkout does, as a logged-in customer
//   with the publishable key, and reads them back the way the tracking page does.
//   Uses ONLY its own throwaway users and store (@klows-ordertest.test), never the seeded
//   demo stores, so a demo store never gets an extra order or becomes full. Everything it
//   creates is deleted at the end, even when a check fails or the run stops early.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  MAX_QTY,
  addItem,
  addToCarts,
  cartCount,
  cartOf,
  cartsCount,
  cartsSubtotal,
  cartProblems,
  cartSubtotal,
  newCartWith,
  orderItems,
  orderTotal,
  parseCart,
  parseCarts,
  refreshItems,
  removeCart,
  removeItem,
  setItemQty,
  updateCart,
  type Cart,
  type Carts,
} from "../src/lib/cart.ts";
import {
  PLACE_ORDER_CODES,
  cancelOrderMessage,
  loadMyOrder,
  loadMyOrders,
  orderHeadline,
  placeOrderMessage,
  timeline,
  toPlaceOrderCode,
  type TrackedOrder,
} from "../src/lib/orders.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-ordertest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-ordertest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const TZ = "Asia/Manila";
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function unitTests() {
  console.log("\nCart rules");
  const store = { id: "store-a", name: "Store A" };
  const other = { id: "store-b", name: "Store B" };
  const rice = { productId: "p-rice", name: "Adobo rice", price: 120, emoji: "🍛", category: "rice" };
  const tea = { productId: "p-tea", name: "Iced tea", price: 12.5, emoji: "🥤", category: "drinks" };

  let cart = addItem(null, store, rice, 1) as Cart;
  check("adding to an empty cart starts a cart for that store", cart.vendorId === "store-a" && cart.items.length === 1);
  cart = addItem(cart, store, rice, 2) as Cart;
  check("adding the same food again adds up the quantity", cart.items.length === 1 && cart.items[0].qty === 3);
  cart = addItem(cart, store, tea, 3) as Cart;
  check("adding other food from the same store adds a line", cart.items.length === 2 && cartCount(cart) === 6);
  check("one store's cart never takes another store's food (OTHER_VENDOR)", addItem(cart, other, rice, 1) === "OTHER_VENDOR");
  const fresh = newCartWith(other, rice, 2);
  check("a new cart holds only that store's food", fresh.vendorId === "store-b" && cartCount(fresh) === 2);
  check("quantity never goes above 99", (addItem(cart, store, rice, 500) as Cart).items[0].qty === MAX_QTY);
  check("quantity never goes below 1", setItemQty(cart, "p-rice", 0).items[0].qty === 1);
  check("setting a quantity changes only that line", setItemQty(cart, "p-tea", 5).items[1].qty === 5 && setItemQty(cart, "p-tea", 5).items[0].qty === 3);
  check("removing a line keeps the rest", removeItem(cart, "p-rice")?.items.map((i) => i.productId).join() === "p-tea");
  check("removing the last line empties the cart", removeItem(removeItem(cart, "p-rice")!, "p-tea") === null);
  check("subtotal adds up in centavos (3 × 120 + 3 × 12.50 = 397.50)", cartSubtotal(cart) === 397.5, cartSubtotal(cart));
  check("total adds the delivery fee (397.50 + 30 = 427.50)", orderTotal(cartSubtotal(cart), 30) === 427.5);
  check("0.1 + 0.2 style sums are exact", orderTotal(0.1, 0.2) === 0.3);
  check("items are sent as product ids, quantities and option ids only", JSON.stringify(orderItems(cart)) === JSON.stringify([{ product_id: "p-rice", qty: 3, options: [] }, { product_id: "p-tea", qty: 3, options: [] }]));
  check("a saved cart reads back the same", JSON.stringify(parseCart(JSON.parse(JSON.stringify(cart)))) === JSON.stringify(cart));
  check("a broken saved cart counts as no cart", parseCart({ vendorId: 1 }) === null && parseCart("x") === null && parseCart(null) === null);
  check("a saved quantity above 99 is limited", parseCart({ ...cart, items: [{ ...rice, qty: 1000 }] })?.items[0].qty === 99);
  const refreshed = refreshItems(cart, [{ id: "p-rice", name: "Adobo rice", price: 130, emoji: "🍛", category: "rice" }]);
  check("price changes from the database update the cart", refreshed.changed && refreshed.cart.items[0].price === 130);
  check("no change means the same cart", refreshItems(cart, [{ id: "p-tea", ...tea }]).changed === false);

  console.log("\nCarts from several stores");
  let carts: Carts = addToCarts([], store, rice, 1);
  carts = addToCarts(carts, other, tea, 2);
  check("food from another store goes in its own cart, no question asked", carts.length === 2 && cartOf(carts, "store-a")?.items.length === 1 && cartOf(carts, "store-b")?.items[0].qty === 2);
  check("the newest store is first", carts[0].vendorId === "store-b");
  carts = addToCarts(carts, store, rice, 2);
  check("adding to a store already in the cart adds up in its own cart", carts.length === 2 && cartOf(carts, "store-a")?.items[0].qty === 3 && carts[0].vendorId === "store-b");
  check("no store's cart ever holds another store's food", carts.every((c) => c.items.every((i) => (c.vendorId === "store-a" ? i.productId === "p-rice" : i.productId === "p-tea"))));
  check("count and subtotal add up over all stores (3 × 120 + 2 × 12.50 = 385)", cartsCount(carts) === 5 && cartsSubtotal(carts) === 385, cartsSubtotal(carts));
  const bChanged = updateCart(carts, "store-b", (c) => setItemQty(c, "p-tea", 7));
  check("changing one store's cart leaves the other one as it was", cartOf(bChanged, "store-b")?.items[0].qty === 7 && cartOf(bChanged, "store-a") === cartOf(carts, "store-a"));
  check("a store's cart that becomes empty is dropped", updateCart(carts, "store-b", (c) => removeItem(c, "p-tea")).map((c) => c.vendorId).join() === "store-a");
  check("ordering (or removing) one store keeps the other store's food", removeCart(carts, "store-b").map((c) => c.vendorId).join() === "store-a" && cartsCount(removeCart(carts, "store-b")) === 3);
  check("each store is sent as its own order", JSON.stringify(orderItems(cartOf(carts, "store-b")!)) === JSON.stringify([{ product_id: "p-tea", qty: 2, options: [] }]));
  check("saved carts read back the same", JSON.stringify(parseCarts(JSON.parse(JSON.stringify(carts)))) === JSON.stringify(carts));
  check("a cart saved before several stores (one cart, not a list) still loads", JSON.stringify(parseCarts(JSON.parse(JSON.stringify(cart)))) === JSON.stringify([cart]));
  check("a broken store's cart is dropped, the others kept", parseCarts([{ vendorId: 1 }, fresh]).length === 1 && parseCarts([{ vendorId: 1 }, fresh])[0].vendorId === "store-b");
  check("nothing saved or junk means no carts", parseCarts(null).length === 0 && parseCarts("x").length === 0 && parseCarts([]).length === 0);
  const twice = parseCarts([fresh, newCartWith(other, rice, 3), newCartWith(other, tea, 1)]);
  check("two saved carts for one store are merged", twice.length === 1 && twice[0].items.length === 2 && twice[0].items[0].qty === 5, twice);
  check("cartOf: no store, or a store not in the cart, gives no cart", cartOf(carts, null) === null && cartOf(carts, "store-x") === null);

  console.log("\nCart checks before checkout");
  const why = { open: "", full: "FULL", closed_now: "HOURS", closed: "CLOSED" };
  const products = [
    { id: "p-rice", vendor_id: "store-a", is_available: true },
    { id: "p-tea", vendor_id: "store-a", is_available: false },
  ];
  const open = { name: "Store A", min_order: 0, status: "open" };
  const ok = cartProblems(addItem(null, store, rice, 1) as Cart, open, products, why);
  check("an open store with available food has no problems", ok.blocking.length === 0 && ok.shortBy === 0);
  const off = cartProblems(cart, open, products, why);
  check("an unavailable item is marked and blocks checkout", off.items["p-tea"] === "Not available now" && off.blocking.length === 1);
  const gone = cartProblems(cart, open, [products[0]], why);
  check("an item no longer on the menu is marked", gone.items["p-tea"] === "No longer on the menu");
  check("a closed store blocks checkout", cartProblems(cart, { ...open, status: "closed" }, products, why).blocking.includes("CLOSED"));
  check("a full store blocks checkout", cartProblems(cart, { ...open, status: "full" }, products, why).blocking.includes("FULL"));
  check("a missing store blocks checkout", cartProblems(cart, null, products, why).blocking.length === 1);
  check("below the minimum order says how much is missing", cartProblems(cart, { ...open, min_order: 500 }, products, why).shortBy === 102.5);

  console.log("\nError messages");
  const ctx = { vendorName: "Store A", minOrder: 150, subtotal: 110 };
  const messages = PLACE_ORDER_CODES.map((c) => placeOrderMessage(c, ctx));
  check("every place_order() code has its own message", messages.every((m) => m.length > 10) && new Set(messages).size === messages.length);
  check("closed: says the store is closed", /closed/i.test(placeOrderMessage("STORE_CLOSED", ctx)));
  check("outside hours: mentions opening hours", /opening hours/i.test(placeOrderMessage("OUTSIDE_HOURS", ctx)));
  check("full: says the store is full for today", /full for today/i.test(placeOrderMessage("FULLY_BOOKED", ctx)));
  check("unavailable: says the food isn't available", /isn't available/i.test(placeOrderMessage("PRODUCT_UNAVAILABLE", ctx)));
  check("below minimum: gives the minimum and what's missing", placeOrderMessage("BELOW_MIN_ORDER", ctx).includes("₱150") && placeOrderMessage("BELOW_MIN_ORDER", ctx).includes("₱40"));
  check("an unknown error becomes UNKNOWN", toPlaceOrderCode("duplicate key value") === "UNKNOWN" && toPlaceOrderCode("FULLY_BOOKED") === "FULLY_BOOKED");
  check("network and unknown errors say the order was not placed", /not placed/.test(placeOrderMessage("NETWORK", ctx)) && /not placed/.test(placeOrderMessage("UNKNOWN", ctx)));
  check("cancel after the vendor answered has a clear message", /already answered/.test(cancelOrderMessage("INVALID_TRANSITION")));

  console.log("\nTimeline");
  const at = "2026-11-30T10:00:00Z";
  const base: TrackedOrder = {
    id: 1, vendor_id: "v", vendor_name: "Store A", vendor_phone: null, pickup_address: null,
    status: "preparing", fulfillment: "pickup", delivery_address: null, subtotal: 100, delivery_fee: 0,
    total: 100, payment_method: "cash", note: null, created_at: at, updated_at: at, ended_at: null, requested_at: null, items: [], timezone: TZ, review: null,
    history: [
      { status: "pending", reason: null, changed_by: "me", created_at: at },
      { status: "accepted", reason: null, changed_by: "vendor", created_at: at },
      { status: "preparing", reason: null, changed_by: "vendor", created_at: at },
    ],
  };
  const t = timeline(base, "me");
  check(
    "pickup: placed, accepted, preparing, ready for pickup, completed",
    t.map((s) => s.status).join() === "pending,accepted,preparing,ready_for_pickup,completed",
  );
  check("steps reached are done, the current one is now", t.map((s) => s.state).join() === "done,done,now,todo,todo");
  check("delivery orders show 'on the way'", timeline({ ...base, fulfillment: "delivery" }, "me")[3].status === "out_for_delivery");
  const declined = timeline(
    { ...base, status: "declined", history: [base.history[0], { status: "declined", reason: "Too far", changed_by: "vendor", created_at: at }] },
    "me",
  );
  check("declined: shows the steps reached, then the decline with its reason", declined.map((s) => s.state).join() === "done,ended" && declined[1].reason === "Too far");
  const mineCancel = { ...base, status: "cancelled" as const, history: [base.history[0], { status: "cancelled" as const, reason: null, changed_by: "me", created_at: at }] };
  check("cancelled by the customer says so", timeline(mineCancel, "me")[1].label === "Cancelled by you" && orderHeadline(mineCancel, "me").title === "You cancelled this order");
  check("ready for pickup tells the customer to pay in cash", /₱100 in cash/.test(orderHeadline({ ...base, status: "ready_for_pickup" }, "me").text));
}

// ---------------------------------------------------------------------------
// Part 2: real orders against the linked project (throwaway store and users only)
// ---------------------------------------------------------------------------

async function deleteTestUsers() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(DOMAIN)) {
        // FK cascades remove the profile, store, hours, products, orders and history.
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
  await client.realtime.setAuth(signIn.data.session.access_token);
  return { id: created.data.user.id, client };
}

async function countOrders(vendorIds?: string[]): Promise<number> {
  let q = admin.from("orders").select("id", { count: "exact", head: true });
  if (vendorIds) q = q.in("vendor_id", vendorIds);
  const { count, error } = await q;
  if (error) throw new Error(`count orders: ${error.message}`);
  return count ?? 0;
}

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed
  const ordersBefore = await countOrders();

  const vendor = await makeUser("vendor", "vendor");
  const customer = await makeUser("customer", "customer");

  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: vendor.id,
        name: "Order Test Kitchen",
        country_code: "PH",
        timezone: TZ,
        location: "SRID=4326;POINT(0 0)", // far from every demo store
        pickup_address: "12 Test Street",
        contact_phone: "0900 333 4444",
        offers_pickup: true,
        offers_delivery: true,
        delivery_fee: 30,
        min_order: 100,
        is_open: true,
        daily_capacity: 5,
      })
      .select("id, name")
      .single(),
    "insert store",
  );
  testStoreIds.push(store.id);
  must(
    await admin
      .from("operating_hours")
      .insert([0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: store.id, day_of_week: d, opens: "00:00", closes: "23:59:59" }))),
    "insert hours",
  );
  const rows = must(
    await admin
      .from("products")
      .insert([
        { vendor_id: store.id, name: "Test adobo rice", price: 120, category: "rice", emoji: "🍛" },
        { vendor_id: store.id, name: "Test iced tea", price: 35.5, category: "drinks", emoji: "🥤" },
      ])
      .select("id, name, price, emoji, category"),
    "insert products",
  );
  const rice = rows.find((r) => r.name === "Test adobo rice")!;
  const tea = rows.find((r) => r.name === "Test iced tea")!;
  const asItem = (r: typeof rice) => ({ productId: r.id, name: r.name, price: Number(r.price), emoji: r.emoji, category: r.category });

  console.log("\nPlacing an order the way checkout does");
  let cart = addItem(null, store, asItem(rice), 2) as Cart;
  cart = addItem(cart, store, asItem(tea), 1) as Cart;
  const subtotal = cartSubtotal(cart); // 2 × 120 + 35.50 = 275.50
  const placed = await customer.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "delivery",
    p_items: orderItems(cart),
    p_delivery_address: "  7 Customer Road  ",
    p_note: "Less spicy please",
    // Step 16: a real spot (a pin) inside the store's 3 km delivery area.
    p_delivery_lat: 0.001,
    p_delivery_lng: 0.001,
    p_delivery_source: "pin",
  });
  check("place_order returns an order number", !placed.error && Number(placed.data) >= 1001, placed.error?.message);
  const orderId = Number(placed.data);

  const order = await loadMyOrder(customer.client, orderId);
  check("the customer can load the order", !!order);
  if (order) {
    const items = order.items.map((i) => `${i.qty}x${i.name}@${i.price}`).sort().join("|");
    check("the order has the right items, quantities and prices", items === "1xTest iced tea@35.5|2xTest adobo rice@120", items);
    check("subtotal matches the cart (₱275.50)", order.subtotal === subtotal && subtotal === 275.5, order.subtotal);
    check("delivery fee is the store's fee (₱30)", order.delivery_fee === 30, order.delivery_fee);
    check("total = subtotal + fee (₱305.50), same as checkout showed", order.total === orderTotal(subtotal, 30) && order.total === 305.5, order.total);
    check("status starts as pending, with one history row", order.status === "pending" && order.history.length === 1);
    check("cash only", order.payment_method === "cash");
    check("delivery address and note are saved (trimmed)", order.delivery_address === "7 Customer Road" && order.note === "Less spicy please");
    check("pickup address stays hidden before the vendor accepts", order.pickup_address === null);
    check("times are shown in the store's time zone", order.timezone === TZ);
  }
  const list = await loadMyOrders(customer.client);
  check("the order shows in the customer's order history", list.some((o) => o.id === orderId));

  console.log("\nLive updates");
  const events: unknown[] = [];
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    setTimeout(() => reject(new Error("Realtime did not connect in 15 s")), 15000);
  });
  const channel = customer.client
    .channel(`orders:${orderId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `id=eq.${orderId}` }, (p) => {
      events.push(p);
    })
    .on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === "postgres_changes" && payload.status === "ok") resolveReady();
    })
    .subscribe();
  await ready;
  check("Realtime confirms the subscription (system message ok)", true);

  const accept = await vendor.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: "accepted" });
  check("the vendor accepts the order", !accept.error, accept.error?.message);
  for (let i = 0; i < 50 && events.length === 0; i++) await sleep(200);
  check("the customer gets a Realtime event when the status changes", events.length > 0);
  await customer.client.removeChannel(channel);

  const afterAccept = await loadMyOrder(customer.client, orderId);
  check("after accepting: status accepted, two history rows", afterAccept?.status === "accepted" && afterAccept.history.length === 2);
  check("after accepting: the pickup address is shown", afterAccept?.pickup_address === "12 Test Street");
  const tooLate = await customer.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: "cancelled" });
  check("the customer can't cancel after the vendor accepted", tooLate.error?.message === "INVALID_TRANSITION");

  console.log("\nCustomer cancels a pending order");
  const second = await customer.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: rice.id, qty: 1 }],
  });
  check("a pickup order is placed", !second.error, second.error?.message);
  const cancel = await customer.client.rpc("update_order_status", { p_order_id: Number(second.data), p_new_status: "cancelled" });
  check("the customer cancels it while pending", !cancel.error, cancel.error?.message);
  const cancelled = await loadMyOrder(customer.client, Number(second.data));
  check(
    "the timeline says 'Cancelled by you'",
    !!cancelled && cancelled.status === "cancelled" && timeline(cancelled, customer.id).at(-1)?.label === "Cancelled by you",
  );

  console.log("\nA full or closed store blocks the order");
  const storeOrders = await countOrders([store.id]);
  // One order counts today (the accepted one; the cancelled one frees its slot).
  must(await admin.from("vendors").update({ daily_capacity: 1 }).eq("id", store.id), "set capacity 1");
  const full = await customer.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: rice.id, qty: 1 }],
  });
  check("a full store refuses the order with FULLY_BOOKED", full.error?.message === "FULLY_BOOKED", full.error?.message ?? "no error");
  check(
    "  … and checkout shows: " + placeOrderMessage(toPlaceOrderCode(full.error?.message), { vendorName: store.name, minOrder: 100, subtotal: 120 }),
    /full for today/.test(placeOrderMessage(toPlaceOrderCode(full.error?.message), { vendorName: store.name, minOrder: 100, subtotal: 120 })),
  );

  must(await admin.from("vendors").update({ daily_capacity: 5, is_open: false }).eq("id", store.id), "close store");
  const closed = await customer.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: rice.id, qty: 1 }],
  });
  check("a closed store refuses the order with STORE_CLOSED", closed.error?.message === "STORE_CLOSED", closed.error?.message ?? "no error");
  check(
    "  … and checkout shows: " + placeOrderMessage(toPlaceOrderCode(closed.error?.message), { vendorName: store.name, minOrder: 100, subtotal: 120 }),
    /closed right now/.test(placeOrderMessage(toPlaceOrderCode(closed.error?.message), { vendorName: store.name, minOrder: 100, subtotal: 120 })),
  );
  check("refused orders are not saved", (await countOrders([store.id])) === storeOrders);

  const ordersAfter = await countOrders();
  const testOrders = await countOrders(testStoreIds);
  check("no order was added to any other store (demo stores untouched)", ordersAfter - testOrders === ordersBefore, {
    ordersBefore,
    ordersAfter,
    testOrders,
  });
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
        check("cleanup: the test store and its orders are gone", count === 0, count);
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
