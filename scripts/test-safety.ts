// Account safety test (Step 20). Run with: npm run test:safety
//
// Part 1 (unit): the new place_order() messages and the block rules (src/lib/orders.ts,
//   src/lib/blocks.ts), and that the app's limit matches the database's.
// Part 2 (database), on its own throwaway users and stores (@klows-safetytest.test) in the
//   ocean far from the demo stores, deleted afterwards even on failure:
//   - at most 2 pending orders per customer (TOO_MANY_PENDING), at any stores; a problem
//     with the order itself is reported first; cancelling or an accept frees a slot; two
//     checkouts at the same moment at two stores can't both pass;
//   - store blocks: block_customer() / unblock_customer() / my_blocked_customers() /
//     order_customer_block() (owner only, forged ids, suspended vendor, deleted customer),
//     the table's RLS and grants (no customer_id, no direct writes), place_order()'s
//     BLOCKED_BY_STORE at that store only, orders already placed still handled, and
//     delete_account() removing the blocks (as customer and as vendor).
//   SUPABASE_SECRET_KEY is used only for setup, cleanup and delete_account() (service role
//   only, as in the app).

import { readFileSync, readdirSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { MAX_PENDING_ORDERS, PLACE_ORDER_CODES, placeOrderMessage, toPlaceOrderCode } from "../src/lib/orders.ts";
import { BLOCK_DONE, UNBLOCK_DONE, blockMessage, parseBlockedCustomers } from "../src/lib/blocks.ts";
import { blockCustomerWith, loadBlockedCustomers, loadOrderBlock, unblockCustomerWith } from "../src/lib/blocks-server.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-safetytest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-safetytest.")) throw new Error("Unsafe test domain");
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

const code = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function unitTests() {
  console.log("\nMessages and rules");
  check("the limit is 2 pending orders", MAX_PENDING_ORDERS === 2);
  const migrations = readdirSync("supabase/migrations").filter((f) => f.endsWith("_account_safety.sql"));
  const sql = migrations.length === 1 ? readFileSync(`supabase/migrations/${migrations[0]}`, "utf8") : "";
  check("place_order() uses the same limit as the app", /o\.status = 'pending'\s*\)\s*>=\s*2 then/.test(sql) && sql.includes(`>= ${MAX_PENDING_ORDERS} then`), migrations);
  check("both new codes are known place_order() codes", toPlaceOrderCode("TOO_MANY_PENDING") === "TOO_MANY_PENDING" && toPlaceOrderCode("BLOCKED_BY_STORE") === "BLOCKED_BY_STORE" && PLACE_ORDER_CODES.length === new Set(PLACE_ORDER_CODES).size);
  const ctx = { vendorName: "Ate Test's", minOrder: 0, subtotal: 100 };
  const pending = placeOrderMessage("TOO_MANY_PENDING", ctx);
  check("TOO_MANY_PENDING says 2 orders are waiting and what to do", pending.includes("2 orders waiting") && /cancel one/i.test(pending), pending);
  const blocked = placeOrderMessage("BLOCKED_BY_STORE", ctx);
  check("BLOCKED_BY_STORE names the store and says other stores still work", blocked.startsWith("Ate Test's isn't taking orders from you") && blocked.includes("other stores"), blocked);
  check("block messages for every code", ["ALREADY_BLOCKED", "BLOCK_NOT_FOUND", "CUSTOMER_DELETED", "ORDER_NOT_FOUND", "ACCOUNT_SUSPENDED"].every((c) => blockMessage(c) !== blockMessage("NETWORK")) && /connection/.test(blockMessage("NETWORK")));
  const parsed = parseBlockedCustomers([{ id: "7", customer_name: "Juan Test", order_id: "1042", created_at: "2026-12-06T01:00:00Z" }, { id: 8, customer_name: "", order_id: null, created_at: "x" }]);
  check("parseBlockedCustomers: numbers, a missing name, a gone order", parsed[0].id === 7 && parsed[0].order_id === 1042 && parsed[1].customer_name === "Customer" && parsed[1].order_id === null && parseBlockedCustomers(null).length === 0, parsed);
}

// ---------------------------------------------------------------------------
// Part 2: database
// ---------------------------------------------------------------------------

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

async function makeUser(name: string, role: "customer" | "vendor"): Promise<TestUser> {
  const email = `${name}${DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: `Test ${name}`, phone: "0900 555 6666" },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  return { id: created.data.user.id, client };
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

const testStoreIds: string[] = [];
// "Deleted user" profiles left by delete_account() (their login is deleted by deleteTestUsers()).
const leftoverProfiles = new Set<string>();

async function makeStore(owner: TestUser, name: string, lng: number, tz: string) {
  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: owner.id,
        name,
        country_code: "PH",
        timezone: tz,
        // South Atlantic: far from every demo store.
        location: `SRID=4326;POINT(${lng} -40)`,
        pickup_address: "1 Safety Street",
        contact_phone: "0900 777 8888",
        offers_pickup: true,
        offers_delivery: false,
        delivery_fee: 0,
        min_order: 0,
        prep_minutes: 10,
        is_open: true,
        daily_capacity: 40,
      })
      .select("id, name")
      .single(),
    `insert ${name}`,
  );
  testStoreIds.push(store.id);
  must(
    await admin
      .from("operating_hours")
      .insert([0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: store.id, day_of_week: d, opens: "00:00", closes: "23:59:59" }))),
    "insert hours",
  );
  const product = must(
    await admin.from("products").insert({ vendor_id: store.id, name: `${name} rice`, price: 80, category: "rice", emoji: "🍚" }).select("id").single(),
    "insert product",
  );
  return { id: store.id as string, name: store.name as string, product: product.id as string };
}

type Store = Awaited<ReturnType<typeof makeStore>>;

const place = (who: TestUser, store: Store) =>
  who.client.rpc("place_order", {
    p_vendor_id: store.id,
    p_fulfillment: "pickup",
    p_items: [{ product_id: store.product, qty: 1 }],
  });

async function placeOk(who: TestUser, store: Store, what: string): Promise<number> {
  const r = await place(who, store);
  check(what, !r.error && Number(r.data) >= 1001, r.error?.message);
  return Number(r.data);
}

const setStatus = (who: TestUser, orderId: number, status: string, reason?: string) =>
  who.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: status, p_reason: reason ?? null });

async function pendingCount(customerId: string): Promise<number> {
  const { count, error } = await admin.from("orders").select("id", { count: "exact", head: true }).eq("customer_id", customerId).eq("status", "pending");
  if (error) throw new Error(`count pending: ${error.message}`);
  return count ?? 0;
}

// Ends a store's active orders (the store's owner declines or cancels), e.g. before deleting;
// only one customer's when customerId is given.
async function endActiveOrders(owner: TestUser, storeId: string, customerId?: string) {
  let q = admin.from("orders").select("id, status").eq("vendor_id", storeId).not("status", "in", "(completed,declined,cancelled)");
  if (customerId) q = q.eq("customer_id", customerId);
  const rows = must(await q, "active orders");
  for (const o of rows) {
    const r = await setStatus(owner, o.id, o.status === "pending" ? "declined" : "cancelled", "Closed");
    if (r.error) throw new Error(`end order ${o.id}: ${r.error.message}`);
  }
}

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed
  const tz = midDayZone();
  console.log(`\n(stores use ${tz}, where it is mid-day now)`);

  const vendorA = await makeUser("vendora", "vendor");
  const vendorB = await makeUser("vendorb", "vendor");
  const juan = await makeUser("juan", "customer");
  const maria = await makeUser("maria", "customer");
  const pedro = await makeUser("pedro", "customer");
  const storeA = await makeStore(vendorA, "Safety Kitchen A", -30, tz);
  const storeB = await makeStore(vendorB, "Safety Kitchen B", -30.5, tz);

  console.log("\nAt most 2 pending orders");
  const j1 = await placeOk(juan, storeA, "1st pending order (store A) is placed");
  const j2 = await placeOk(juan, storeB, "2nd pending order (store B) is placed");
  check("a 3rd at store A is refused: TOO_MANY_PENDING", code(await place(juan, storeA)) === "TOO_MANY_PENDING");
  check("...and at store B too (the limit is for all stores together)", code(await place(juan, storeB)) === "TOO_MANY_PENDING");
  check("nothing was saved: still 2 pending", (await pendingCount(juan.id)) === 2);
  must(await admin.from("vendors").update({ is_open: false }).eq("id", storeB.id), "close B");
  check("a problem with the order itself comes first (STORE_CLOSED, not TOO_MANY_PENDING)", code(await place(juan, storeB)) === "STORE_CLOSED");
  must(await admin.from("vendors").update({ is_open: true }).eq("id", storeB.id), "open B");
  check("another customer isn't affected", code(await place(maria, storeA)) === "ok");

  check("the customer cancels one (setup)", code(await setStatus(juan, j1, "cancelled")) === "ok");
  const j3 = await placeOk(juan, storeA, "after cancelling one, an order can be placed again");
  check("2 pending again: refused", code(await place(juan, storeA)) === "TOO_MANY_PENDING");
  check("store B accepts one (setup)", code(await setStatus(vendorB, j2, "accepted")) === "ok");
  await placeOk(juan, storeB, "an accepted order doesn't count: one more can be placed");
  check("accepted + 2 pending: the next is refused", code(await place(juan, storeA)) === "TOO_MANY_PENDING");
  check("preparing doesn't count either (setup: A accepts and prepares one)", code(await setStatus(vendorA, j3, "accepted")) === "ok" && code(await setStatus(vendorA, j3, "preparing")) === "ok");
  await placeOk(juan, storeA, "with 1 accepted, 1 preparing and 1 pending, a 2nd pending is placed");
  check("...and a 3rd pending is refused", code(await place(juan, storeB)) === "TOO_MANY_PENDING");

  console.log("\nTwo checkouts at the same moment");
  // Pedro: 1 pending, then two stores at once. Only one may pass.
  for (let round = 1; round <= 3; round++) {
    await placeOk(pedro, storeA, `round ${round}: 1 pending (setup)`);
    const [a, b] = await Promise.all([place(pedro, storeA), place(pedro, storeB)]);
    const codes = [code(a), code(b)].sort();
    check(`round ${round}: one is placed, the other gets TOO_MANY_PENDING`, codes[0] === "TOO_MANY_PENDING" && codes[1] === "ok", codes);
    check(`round ${round}: exactly 2 pending`, (await pendingCount(pedro.id)) === 2);
    await endActiveOrders(vendorA, storeA.id, pedro.id);
    await endActiveOrders(vendorB, storeB.id, pedro.id);
  }

  console.log("\nBlocking a customer");
  // Maria has one pending order at store A (from above).
  const mariaOrder = must(await admin.from("orders").select("id").eq("customer_id", maria.id).eq("vendor_id", storeA.id).eq("status", "pending").single(), "maria's order").id as number;
  check("order_customer_block: not blocked yet = null", (await loadOrderBlock(vendorA.client, mariaOrder)) === null);
  check("another store can't block from this order (ORDER_NOT_FOUND)", code(await vendorB.client.rpc("block_customer", { p_order_id: mariaOrder })) === "ORDER_NOT_FOUND");
  check("the customer can't call it on her own order (ORDER_NOT_FOUND)", code(await maria.client.rpc("block_customer", { p_order_id: mariaOrder })) === "ORDER_NOT_FOUND");
  check("logged out: refused", (await createClient(url!, publishableKey!, noSession).rpc("block_customer", { p_order_id: mariaOrder })).error !== null);
  check("an unknown order: ORDER_NOT_FOUND", code(await vendorA.client.rpc("block_customer", { p_order_id: 999999999 })) === "ORDER_NOT_FOUND");

  must(await admin.from("profiles").update({ suspended_at: new Date().toISOString() }).eq("id", vendorA.id), "suspend vendor A");
  check("a suspended vendor can't block (ACCOUNT_SUSPENDED)", code(await vendorA.client.rpc("block_customer", { p_order_id: mariaOrder })) === "ACCOUNT_SUSPENDED");
  must(await admin.from("profiles").update({ suspended_at: null }).eq("id", vendorA.id), "unsuspend vendor A");

  const blocked = await blockCustomerWith(vendorA.client, mariaOrder);
  check("the store's owner blocks her (the app's blockCustomerWith)", blocked.ok && blocked.message === BLOCK_DONE && !!blocked.blockId, blocked);
  const blockId = blocked.ok ? blocked.blockId! : 0;
  const saved = must(await admin.from("store_blocks").select("vendor_id, customer_id, order_id").eq("id", blockId).single(), "read block");
  check("the block is for her and this store, from this order (taken from the order)", saved.vendor_id === storeA.id && saved.customer_id === maria.id && saved.order_id === mariaOrder, saved);
  check("blocking again: ALREADY_BLOCKED", code(await vendorA.client.rpc("block_customer", { p_order_id: mariaOrder })) === "ALREADY_BLOCKED");
  check("order_customer_block: the block id", (await loadOrderBlock(vendorA.client, mariaOrder)) === blockId);
  check("order_customer_block: null for another store's owner", (await loadOrderBlock(vendorB.client, mariaOrder)) === null);
  check("order_customer_block: null for another customer's order", (await loadOrderBlock(vendorA.client, j3)) === null);
  check("order_customer_block: null for the customer herself", (await loadOrderBlock(maria.client, mariaOrder)) === null);

  const list = await loadBlockedCustomers(vendorA.client);
  check("my_blocked_customers: her name, the order, the time", list.length === 1 && list[0].id === blockId && list[0].customer_name === "Test maria" && list[0].order_id === mariaOrder && !!list[0].created_at, list);
  check("my_blocked_customers: another store sees none", (await loadBlockedCustomers(vendorB.client)).length === 0);
  check("my_blocked_customers: a customer sees none", (await loadBlockedCustomers(maria.client)).length === 0);

  console.log("\nstore_blocks RLS and grants");
  const ownRows = await vendorA.client.from("store_blocks").select("id, vendor_id, order_id, created_at");
  check("the owner reads the store's block (without the customer id)", !ownRows.error && ownRows.data?.length === 1, ownRows.error?.message);
  check("customer_id can't be read, not even by the owner", (await vendorA.client.from("store_blocks").select("customer_id")).error !== null);
  check("another vendor reads nothing", (await vendorB.client.from("store_blocks").select("id")).data?.length === 0);
  check("the blocked customer reads nothing", (await maria.client.from("store_blocks").select("id")).data?.length === 0);
  check("logged out: nothing", !(await createClient(url!, publishableKey!, noSession).from("store_blocks").select("id")).data?.length);
  check("no direct insert", (await vendorA.client.from("store_blocks").insert({ vendor_id: storeA.id, order_id: j3 })).error !== null);
  check("no direct insert with a forged customer", (await vendorA.client.from("store_blocks").insert({ vendor_id: storeA.id, customer_id: juan.id })).error !== null);
  await vendorA.client.from("store_blocks").delete().eq("id", blockId);
  await vendorA.client.from("store_blocks").update({ order_id: j3 }).eq("id", blockId);
  const still = must(await admin.from("store_blocks").select("order_id").eq("id", blockId).maybeSingle(), "block still there");
  check("no direct delete or update (the row is unchanged)", still?.order_id === mariaOrder, still);

  console.log("\nA blocked customer");
  check("can't order at that store: BLOCKED_BY_STORE", code(await place(maria, storeA)) === "BLOCKED_BY_STORE");
  check("can still order at another store", code(await place(maria, storeB)) === "ok");
  check("with 2 pending, the block is still what she's told at that store", (await pendingCount(maria.id)) === 2 && code(await place(maria, storeA)) === "BLOCKED_BY_STORE");
  check("her order placed before the block is still handled (Accept)", code(await setStatus(vendorA, mariaOrder, "accepted")) === "ok");
  check("...and the chat on it still works", code(await maria.client.rpc("send_message", { p_order_id: mariaOrder, p_body: "Still coming?" })) === "ok");
  check("another customer still orders at that store", code(await place(juan, storeA)) !== "BLOCKED_BY_STORE");

  console.log("\nUnblocking");
  check("another store's owner can't unblock (BLOCK_NOT_FOUND)", code(await vendorB.client.rpc("unblock_customer", { p_block_id: blockId })) === "BLOCK_NOT_FOUND");
  check("the customer can't unblock herself (BLOCK_NOT_FOUND)", code(await maria.client.rpc("unblock_customer", { p_block_id: blockId })) === "BLOCK_NOT_FOUND");
  const un = await unblockCustomerWith(vendorA.client, blockId);
  check("the owner unblocks (the app's unblockCustomerWith)", un.ok && un.message === UNBLOCK_DONE, un);
  check("unblocking again: BLOCK_NOT_FOUND", code(await vendorA.client.rpc("unblock_customer", { p_block_id: blockId })) === "BLOCK_NOT_FOUND");
  check("the list is empty again", (await loadBlockedCustomers(vendorA.client)).length === 0);
  await endActiveOrders(vendorB, storeB.id);
  check("she can order at that store again", code(await place(maria, storeA)) === "ok");

  console.log("\nDeleting an account removes its blocks");
  // Pedro (customer): ordered at both stores; both block him, then his account is deleted.
  await endActiveOrders(vendorA, storeA.id);
  await endActiveOrders(vendorB, storeB.id);
  // The races above don't have to give him an order at store B (store A's request goes out
  // first and may win every round), so make sure he has one, then end it (his account is
  // deleted below, which needs no active orders).
  const pedroAtB = must(await admin.from("orders").select("id").eq("customer_id", pedro.id).eq("vendor_id", storeB.id).limit(1), "pedro at B");
  if (!pedroAtB.length) {
    await placeOk(pedro, storeB, "he orders at store B too (setup)");
    await endActiveOrders(vendorB, storeB.id);
  }
  const pedroA = must(await admin.from("orders").select("id").eq("customer_id", pedro.id).eq("vendor_id", storeA.id).limit(1).single(), "pedro A").id as number;
  check("store A blocks him (setup)", code(await vendorA.client.rpc("block_customer", { p_order_id: pedroA })) === "ok");
  const pedroB = must(await admin.from("orders").select("id").eq("customer_id", pedro.id).eq("vendor_id", storeB.id).limit(1).single(), "pedro B").id as number;
  check("store B blocks him (setup)", code(await vendorB.client.rpc("block_customer", { p_order_id: pedroB })) === "ok");
  const del = await admin.rpc("delete_account", { p_user_id: pedro.id });
  check("delete_account(customer) runs", !del.error, del.error?.message);
  leftoverProfiles.add(pedro.id);
  const pedroBlocks = must(await admin.from("store_blocks").select("id").eq("customer_id", pedro.id), "pedro blocks");
  check("his blocks are gone", pedroBlocks.length === 0, pedroBlocks);
  check("blocking a deleted customer: CUSTOMER_DELETED", code(await vendorA.client.rpc("block_customer", { p_order_id: pedroA })) === "CUSTOMER_DELETED");

  // Vendor B: blocks Juan, then deletes the account.
  const juanB = must(await admin.from("orders").select("id").eq("customer_id", juan.id).eq("vendor_id", storeB.id).limit(1).single(), "juan B").id as number;
  check("store B blocks Juan (setup)", code(await vendorB.client.rpc("block_customer", { p_order_id: juanB })) === "ok");
  await endActiveOrders(vendorB, storeB.id);
  const delVendor = await admin.rpc("delete_account", { p_user_id: vendorB.id });
  check("delete_account(vendor) runs", !delVendor.error, delVendor.error?.message);
  leftoverProfiles.add(vendorB.id);
  const storeBBlocks = must(await admin.from("store_blocks").select("id").eq("vendor_id", storeB.id), "store B blocks");
  check("the store's blocks are gone", storeBBlocks.length === 0, storeBBlocks);
  check("Juan's other block-free store still takes his orders (store A, not blocked)", code(await place(juan, storeA)) !== "BLOCKED_BY_STORE");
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
      for (const id of leftoverProfiles) await admin.from("profiles").delete().eq("id", id);
      if (testStoreIds.length) {
        const { count } = await admin.from("vendors").select("id", { count: "exact", head: true }).in("id", testStoreIds);
        check("cleanup: the test stores, their orders and blocks are gone", count === 0, count);
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
