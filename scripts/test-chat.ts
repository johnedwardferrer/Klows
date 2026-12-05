// Order chat test (Step 14). Run with: npm run test:chat
//
// Part 1 (unit): the rules in src/lib/chat.ts (when the chat closes, the text checks, a
//   message for every error code, the vendor's quick replies, the unread badges, "Seen",
//   day lines in a non-Manila time zone).
// Part 2 (database): send_message(), mark_chat_read(), my_unread_messages() and the table
//   rules behind them (RLS, column grants, the triggers): only the order's customer and the
//   store's owner read and send; a third customer and a third vendor see nothing, can't send
//   and get no Realtime event; forged sender_id refused; empty / too long / too fast refused;
//   read_at only on the other person's messages, set once, never cleared; no edit, no
//   delete; orders.ended_at set by update_order_status() for completed, declined and
//   cancelled; sending allowed until 24 hours after ended_at and refused after; changing
//   another column of an ended order doesn't reopen the chat; logged-out refused. Uses ONLY
//   its own throwaway users and stores (@klows-chattest.test), far from the demo stores, and
//   deletes everything at the end, even when a check fails or the run stops.
//   SUPABASE_SECRET_KEY is used only for setup (orders, backdating ended_at) and cleanup.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import {
  CHAT_CODES,
  CHAT_OPEN_HOURS,
  MAX_MESSAGE,
  chatClosesAt,
  chatDayLabel,
  chatMessage,
  checkMessage,
  cleanMessage,
  closingText,
  isChatOpen,
  lastSeenId,
  loadChat,
  loadUnread,
  ordersNeedingVendor,
  ordersWithUnread,
  quickReplies,
  showChatButton,
  startsNewDay,
  unreadText,
  type ChatMessage,
} from "../src/lib/chat.ts";
import { markChatReadWith, sendMessageWith } from "../src/lib/chat-server.ts";
import { loadMyOrder } from "../src/lib/orders.ts";
import { loadVendorOrder } from "../src/lib/vendor-orders.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-chattest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-chattest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
// In the Indian Ocean, far from every demo store (and from the other tests' spots).
const SPOT = { lat: -40, lng: 80 };
const OTHER_SPOT = { lat: -40.2, lng: 80.2 };
const HOUR = 3600_000;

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
// The database allows about 1 message per second per person per order.
const GAP = 1100;

// ---------------------------------------------------------------------------
// Part 1: unit tests
// ---------------------------------------------------------------------------

function msg(id: number, sender: string, at: string, read = false): ChatMessage {
  return { id, order_id: 1, sender_id: sender, body: `m${id}`, created_at: at, read_at: read ? at : null };
}

function unitTests() {
  console.log("\nWhen the chat closes");
  const ended = "2026-12-01T06:00:00Z";
  check("an active order's chat has no closing time", chatClosesAt({ status: "preparing", ended_at: null }) === null);
  check(
    "an ended order closes 24 hours after ended_at",
    chatClosesAt({ status: "completed", ended_at: ended })?.toISOString() === "2026-12-02T06:00:00.000Z",
  );
  check("the rule uses 24 hours", CHAT_OPEN_HOURS === 24);
  for (const status of ["completed", "declined", "cancelled"] as const) {
    const o = { status, ended_at: ended };
    check(
      `${status}: open at 23:59 after, closed at 24:01 after`,
      isChatOpen(o, new Date(Date.parse(ended) + 24 * HOUR - 60_000)) && !isChatOpen(o, new Date(Date.parse(ended) + 24 * HOUR + 60_000)),
    );
  }
  check("an ended order with no ended_at counts as closed", !isChatOpen({ status: "completed", ended_at: null }));
  check("every active status is open", (["pending", "accepted", "preparing", "ready_for_pickup", "out_for_delivery"] as const).every((s) => isChatOpen({ status: s, ended_at: null })));
  const late = new Date(Date.parse(ended) + 48 * HOUR);
  check(
    "Chat button: shown while open, or when closed with messages; hidden when closed and empty",
    showChatButton({ status: "pending", ended_at: null }, false) &&
      showChatButton({ status: "completed", ended_at: ended }, true, late) &&
      !showChatButton({ status: "completed", ended_at: ended }, false, late),
  );
  check(
    "closing text in the store's time zone",
    closingText({ status: "completed", ended_at: ended }, "Asia/Manila") === "You can send messages until Dec 2, 2:00 PM." &&
      closingText({ status: "preparing", ended_at: null }, "Asia/Manila") === "",
    closingText({ status: "completed", ended_at: ended }, "Asia/Manila"),
  );

  console.log("\nText checks and messages");
  check("empty and only spaces/new lines: Type a message first", checkMessage("") === "Type a message first." && checkMessage("  \n\t ") === "Type a message first.");
  check(`${MAX_MESSAGE} characters is fine, one more is not`, checkMessage("a".repeat(MAX_MESSAGE)) === "" && /1,000/.test(checkMessage("a".repeat(MAX_MESSAGE + 1))));
  check("spaces at the ends don't count", checkMessage(`  ${"a".repeat(MAX_MESSAGE)}\n`) === "" && cleanMessage("  hi \n") === "hi");
  check("new lines inside a message are kept", cleanMessage(" a\nb ") === "a\nb");
  const generic = chatMessage("SOMETHING_ELSE");
  check(
    "every error code has its own message",
    CHAT_CODES.every((c) => chatMessage(c) !== generic && chatMessage(c).length > 0) && new Set(CHAT_CODES.map(chatMessage)).size === CHAT_CODES.length,
  );
  check("a network error says the message wasn't sent", /couldn't send/.test(chatMessage("NETWORK")));

  console.log("\nQuick replies");
  const del = quickReplies("delivery");
  const pick = quickReplies("pickup");
  check("delivery: On the way, not Ready for pickup", del.includes("On the way") && !del.includes("Ready for pickup"));
  check("pickup: Ready for pickup, not On the way", pick.includes("Ready for pickup") && !pick.includes("On the way"));
  check("both: Sorry, this item is sold out", del.includes("Sorry, this item is sold out") && pick.includes("Sorry, this item is sold out"));

  console.log("\nBadges");
  const unread = new Map([[1, 2], [2, 0], [3, 1]]);
  check("customer Orders tab counts orders with unread messages (not messages)", ordersWithUnread(unread) === 2);
  check(
    "vendor Orders tab: new orders + orders with unread messages, each order once",
    ordersNeedingVendor([{ id: 1, status: "pending" }, { id: 4, status: "pending" }, { id: 3, status: "preparing" }, { id: 5, status: "accepted" }], unread) === 3,
  );
  check("no unread: no badge", ordersWithUnread(new Map()) === 0 && ordersNeedingVendor([{ id: 9, status: "completed" }], new Map()) === 0);
  check("pill text", unreadText(2) === "2 new" && unreadText(120) === "99+ new");

  console.log("\nSeen and day lines");
  const t = "2026-12-01T03:00:00Z";
  check("Seen goes under my newest message once it's read", lastSeenId([msg(1, "me", t, true), msg(2, "you", t), msg(3, "me", t, true)], "me") === 3);
  check("no Seen while my newest message is unread", lastSeenId([msg(1, "me", t, true), msg(2, "me", t)], "me") === null);
  check("no Seen with no own messages", lastSeenId([msg(1, "you", t, true)], "me") === null);
  // New York: 2026-12-01T03:00Z is still Nov 30 there; 2026-12-01T06:00Z is Dec 1.
  const ny = "America/New_York";
  const nowNy = new Date("2026-12-01T15:00:00Z");
  check(
    "Today / Yesterday / a date, in the store's time zone (New York)",
    chatDayLabel("2026-12-01T06:00:00Z", ny, nowNy) === "Today" &&
      chatDayLabel("2026-12-01T03:00:00Z", ny, nowNy) === "Yesterday" &&
      /Nov 29/.test(chatDayLabel("2026-11-29T20:00:00Z", ny, nowNy)),
  );
  const days = [msg(1, "a", "2026-12-01T03:00:00Z"), msg(2, "a", "2026-12-01T04:30:00Z"), msg(3, "a", "2026-12-01T06:00:00Z")];
  check(
    "a day line before the first message and where the store's day changes",
    startsNewDay(days, 0, ny) && !startsNewDay(days, 1, ny) && startsNewDay(days, 2, ny) && !startsNewDay(days, 2, "Asia/Manila"),
  );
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
        // FK cascades remove the profile, store, orders and messages.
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
    user_metadata: { role, full_name: `Chat ${name}`, phone: "0900 111 2222" },
  });
  if (created.error) throw created.error;
  const client = createClient(url!, publishableKey!, noSession);
  const signIn = await testSignIn(client, { email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  await client.realtime.setAuth(signIn.data.session.access_token);
  return { id: created.data.user.id, client };
}

const testStoreIds: string[] = [];
const testOrderIds: number[] = [];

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
        offers_delivery: true,
        is_open: true,
        daily_capacity: 20,
      })
      .select("id")
      .single(),
    `insert ${name}`,
  );
  testStoreIds.push(store.id);
  return store.id as string;
}

// Orders start as pending, made directly with the secret key (setup only): the order path
// has its own tests (test:orders, test:vendor). Status changes below use the real
// update_order_status(), so ended_at is set the way the app sets it.
async function makeOrder(customer: TestUser, vendorId: string, status = "pending"): Promise<number> {
  const row = must(
    await admin
      .from("orders")
      .insert({ customer_id: customer.id, vendor_id: vendorId, fulfillment: "pickup", subtotal: 100, total: 100, status })
      .select("id")
      .single(),
    `insert ${status} order`,
  );
  must(await admin.from("order_items").insert({ order_id: row.id, name: "Test meal", price: 100, qty: 1 }), "insert item");
  testOrderIds.push(Number(row.id));
  return Number(row.id);
}

const code = (r: { error: { message: string } | null }) => r.error?.message ?? "ok";

async function send(who: TestUser, orderId: number, body: string) {
  return who.client.rpc("send_message", { p_order_id: orderId, p_body: body });
}

async function setStatus(who: TestUser, orderId: number, status: string, reason?: string) {
  return who.client.rpc("update_order_status", { p_order_id: orderId, p_new_status: status, p_reason: reason ?? null });
}

async function endedAt(orderId: number): Promise<string | null> {
  return must(await admin.from("orders").select("ended_at").eq("id", orderId).single(), "read ended_at").ended_at;
}

async function backdate(orderId: number, hours: number) {
  must(
    await admin.from("orders").update({ ended_at: new Date(Date.now() - hours * HOUR).toISOString() }).eq("id", orderId),
    "backdate ended_at",
  );
}

// Subscribe the way useLive() does and wait for the "system ok" message.
async function listen(client: SupabaseClient, filter?: string) {
  const events: { at: number; payload: { eventType: string; new: Record<string, unknown> } }[] = [];
  let ready!: () => void;
  const isReady = new Promise<void>((resolve, reject) => {
    ready = resolve;
    setTimeout(() => reject(new Error("Realtime did not connect in 15 s")), 15000);
  });
  const channel = client
    .channel(`test:${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "messages", ...(filter ? { filter } : {}) }, (p) => {
      events.push({ at: Date.now(), payload: p as never });
    })
    .on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension === "postgres_changes" && payload.status === "ok") ready();
    })
    .subscribe();
  await isReady;
  return { events, stop: () => client.removeChannel(channel) };
}

async function waitFor(fn: () => boolean, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(100);
  }
  return fn();
}

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  const vendor = await makeUser("vendor", "vendor");
  const otherVendor = await makeUser("othervendor", "vendor");
  const juan = await makeUser("juan", "customer");
  const maria = await makeUser("maria", "customer");
  const anon = createClient(url!, publishableKey!, noSession);

  const store = await makeStore(vendor, "Chat Test Kitchen", SPOT);
  await makeStore(otherVendor, "Other Chat Kitchen", OTHER_SPOT);
  const a = await makeOrder(juan, store);

  console.log("\nSending and reading");
  const first = await send(juan, a, "  Less spicy please  \n");
  const firstRow = first.data as ChatMessage | null;
  check("the customer sends a message", !first.error && !!firstRow, first.error);
  check("the body is trimmed and the sender is the customer", firstRow?.body === "Less spicy please" && firstRow?.sender_id === juan.id, firstRow);
  check("a new message is unread", firstRow?.read_at === null);
  const vendorSees = await loadChat(vendor.client, a);
  check("the store's owner reads it", vendorSees.length === 1 && vendorSees[0].body === "Less spicy please", vendorSees);
  check("the customer reads it", (await loadChat(juan.client, a)).length === 1);
  check("another customer reads nothing", (await loadChat(maria.client, a)).length === 0);
  check("another vendor reads nothing", (await loadChat(otherVendor.client, a)).length === 0);
  check("logged out reads nothing", ((await anon.from("messages").select("id").eq("order_id", a)).data ?? []).length === 0);

  check("another customer can't send: ORDER_NOT_FOUND", code(await send(maria, a, "hello")) === "ORDER_NOT_FOUND");
  check("another vendor can't send: ORDER_NOT_FOUND", code(await send(otherVendor, a, "hello")) === "ORDER_NOT_FOUND");
  check("logged out can't send", code(await send({ id: "", client: anon }, a, "hello")) !== "ok");
  check("another customer can't insert directly", code(await maria.client.from("messages").insert({ order_id: a, body: "sneaky" })) !== "ok");
  check("another vendor can't insert directly", code(await otherVendor.client.from("messages").insert({ order_id: a, body: "sneaky" })) !== "ok");
  check("an order that doesn't exist: ORDER_NOT_FOUND", code(await send(juan, 999_999_999, "hello")) === "ORDER_NOT_FOUND");

  console.log("\nForged sender, text rules, speed");
  await sleep(GAP);
  const forged = await juan.client.from("messages").insert({ order_id: a, body: "as the vendor", sender_id: vendor.id });
  check("a direct insert with a forged sender_id is refused (no grant)", code(forged) !== "ok", code(forged));
  const direct = await juan.client.from("messages").insert({ order_id: a, body: "  direct  " }).select("sender_id, body").single();
  check("a direct insert of order_id + body works, as the caller, trimmed", !direct.error && direct.data?.sender_id === juan.id && direct.data?.body === "direct", direct.error ?? direct.data);
  await sleep(GAP);
  check("empty: EMPTY_MESSAGE", code(await send(juan, a, "")) === "EMPTY_MESSAGE");
  check("only spaces and new lines: EMPTY_MESSAGE", code(await send(juan, a, "  \n \t ")) === "EMPTY_MESSAGE");
  check("1001 characters: MESSAGE_TOO_LONG", code(await send(juan, a, "a".repeat(1001))) === "MESSAGE_TOO_LONG");
  check("a direct insert of only spaces is refused", code(await juan.client.from("messages").insert({ order_id: a, body: "   " })) !== "ok");
  check("1000 characters is fine", code(await send(juan, a, "b".repeat(1000))) === "ok");
  check("a second message within a second: TOO_FAST", code(await send(juan, a, "again")) === "TOO_FAST");
  check("a direct insert within a second is refused too", code(await juan.client.from("messages").insert({ order_id: a, body: "again" })) === "TOO_FAST");
  check("the other person isn't slowed down by it", code(await send(vendor, a, "Noted, less spicy.")) === "ok");
  await sleep(GAP);
  check("after a second the customer can send again", code(await send(juan, a, "Thank you!")) === "ok");
  await sleep(GAP);
  const both = await Promise.all([send(juan, a, "two at once (1)"), send(juan, a, "two at once (2)")]);
  check(
    "two sends at the same moment: one goes through, the other is TOO_FAST",
    both.filter((r) => !r.error).length === 1 && both.filter((r) => code(r) === "TOO_FAST").length === 1,
    both.map(code),
  );

  console.log("\nUnread and read");
  const juanUnread = await loadUnread(juan.client);
  const vendorUnread = await loadUnread(vendor.client);
  check("the customer has 1 unread (the store's message)", juanUnread.get(a) === 1, [...juanUnread]);
  check("the vendor has 5 unread (the customer's messages)", vendorUnread.get(a) === 5, [...vendorUnread]);
  check("another customer has no unread", (await loadUnread(maria.client)).size === 0);
  const marked = await vendor.client.rpc("mark_chat_read", { p_order_id: a });
  check("mark_chat_read marks the other person's messages", marked.data === 5, marked.error ?? marked.data);
  check("the vendor has no unread now", (await loadUnread(vendor.client)).size === 0);
  check("the vendor's own message stays unread for the customer", (await loadUnread(juan.client)).get(a) === 1);
  const after = await loadChat(juan.client, a);
  const juansMsg = after.find((m) => m.sender_id === juan.id)!;
  const vendorsMsg = after.find((m) => m.sender_id === vendor.id)!;
  check("the customer sees read_at on their messages (for Seen)", after.filter((m) => m.sender_id === juan.id).every((m) => !!m.read_at));
  const markOwn = await vendor.client.from("messages").update({ read_at: new Date().toISOString() }).eq("id", vendorsMsg.id).select("id");
  check("nobody marks their own message read (0 rows)", !markOwn.error && (markOwn.data ?? []).length === 0, markOwn.error ?? markOwn.data);
  const unread1 = must(await admin.from("messages").select("read_at").eq("id", vendorsMsg.id).single(), "read").read_at;
  check("…so it is still unread", unread1 === null);
  const clear = await vendor.client.from("messages").update({ read_at: null }).eq("id", juansMsg.id).select("read_at");
  const stillRead = must(await admin.from("messages").select("read_at").eq("id", juansMsg.id).single(), "read").read_at;
  check("read_at can't be cleared", !!stillRead && stillRead === juansMsg.read_at, { clear: clear.error ?? clear.data, stillRead });
  const fake = await juan.client.from("messages").update({ read_at: "2000-01-01T00:00:00Z" }).eq("id", vendorsMsg.id).select("read_at").single();
  check("a made-up read time becomes the real time", !fake.error && Date.parse(fake.data?.read_at ?? "") > Date.now() - 5 * 60_000, fake.error ?? fake.data);
  const mariaMark = await maria.client.from("messages").update({ read_at: new Date().toISOString() }).eq("order_id", a).select("id");
  check("another customer marks nothing read", (mariaMark.data ?? []).length === 0);
  check("another customer's mark_chat_read marks nothing", (await maria.client.rpc("mark_chat_read", { p_order_id: a })).data === 0);
  check("nobody edits a message (no grant)", code(await juan.client.from("messages").update({ body: "edited" }).eq("id", juansMsg.id)) !== "ok");
  const del = await juan.client.from("messages").delete().eq("id", juansMsg.id).select("id");
  const stillThere = (await admin.from("messages").select("id").eq("id", juansMsg.id)).data ?? [];
  check("nobody deletes a message", stillThere.length === 1, del.error?.message ?? del.data);
  check("app helper: sendMessageWith refuses empty text before calling the database", (await sendMessageWith(juan.client, a, "  ")).ok === false);
  await sleep(GAP);
  const viaApp = await sendMessageWith(juan.client, a, "Via the app helper");
  check("app helper: sendMessageWith sends and returns the message", viaApp.ok && viaApp.sent.body === "Via the app helper", viaApp);
  check("app helper: markChatReadWith works", (await markChatReadWith(vendor.client, a)).ok);

  console.log("\nLive updates");
  const vendorLive = await listen(vendor.client);
  const vendorOrderLive = await listen(vendor.client, `order_id=eq.${a}`);
  const mariaLive = await listen(maria.client);
  const otherLive = await listen(otherVendor.client);
  await sleep(GAP);
  const sentAt = Date.now();
  check("the customer sends while the others listen", code(await send(juan, a, "I'm at the gate")) === "ok");
  const got = await waitFor(() => vendorLive.events.some((e) => e.payload.new?.body === "I'm at the gate"));
  const ev = vendorLive.events.find((e) => e.payload.new?.body === "I'm at the gate");
  check(`the vendor gets the new message live (${ev ? ev.at - sentAt : "-"} ms)`, got);
  check("…on the one-order channel too", await waitFor(() => vendorOrderLive.events.some((e) => e.payload.new?.body === "I'm at the gate")));
  await sleep(3000);
  check("another customer gets no event", mariaLive.events.length === 0, mariaLive.events);
  check("another vendor gets no event", otherLive.events.length === 0, otherLive.events);
  await Promise.all([vendorLive.stop(), vendorOrderLive.stop(), mariaLive.stop(), otherLive.stop()]);

  console.log("\nended_at and the 24-hour limit");
  check("an active order has no ended_at", (await endedAt(a)) === null);
  for (const s of ["accepted", "preparing", "ready_for_pickup"]) must(await setStatus(vendor, a, s), s);
  check("still no ended_at before it ends", (await endedAt(a)) === null);
  must(await setStatus(vendor, a, "completed"), "completed");
  const endA = await endedAt(a);
  check("completed: update_order_status() sets ended_at to now", !!endA && Math.abs(Date.parse(endA) - Date.now()) < 5 * 60_000, endA);
  const vo = await loadVendorOrder(vendor.client, a);
  const co = await loadMyOrder(juan.client, a);
  check("vendor_orders() and customer_orders() return ended_at", vo?.ended_at === endA && co?.ended_at === endA, { vo: vo?.ended_at, co: co?.ended_at });
  await sleep(GAP);
  check("right after it ends the customer can still send", code(await send(juan, a, "Got it, thanks")) === "ok");
  await backdate(a, 23 + 59 / 60);
  await sleep(GAP);
  check("23 h 59 min after it ended: still open", code(await send(vendor, a, "Enjoy!")) === "ok");
  await backdate(a, 24 + 1 / 60);
  check("24 h 1 min after: CHAT_CLOSED for the customer", code(await send(juan, a, "late")) === "CHAT_CLOSED");
  check("…and for the vendor", code(await send(vendor, a, "late")) === "CHAT_CLOSED");
  check("…and a direct insert is refused", code(await juan.client.from("messages").insert({ order_id: a, body: "late" })) !== "ok");
  check("a closed chat can still be read", (await loadChat(juan.client, a)).length > 0 && (await loadChat(vendor.client, a)).length > 0);
  const closedEnd = await endedAt(a);
  must(await admin.from("orders").update({ note: "changed later", updated_at: new Date().toISOString() }).eq("id", a), "change another column");
  check("changing another column of an ended order keeps ended_at", (await endedAt(a)) === closedEnd);
  check("…and doesn't reopen the chat", code(await send(juan, a, "reopen?")) === "CHAT_CLOSED");
  check("a status change on an ended order is refused and keeps ended_at", code(await setStatus(vendor, a, "cancelled", "Closed")) === "INVALID_TRANSITION" && (await endedAt(a)) === closedEnd);

  const b = await makeOrder(juan, store);
  check("declined: the vendor declines with a reason", code(await setStatus(vendor, b, "declined", "Too far")) === "ok");
  check("declined: ended_at is set", !!(await endedAt(b)));
  check("declined: the customer can still ask why", code(await send(juan, b, "Why was it declined?")) === "ok");
  await backdate(b, 24.1);
  check("declined: closed after 24 hours", code(await send(vendor, b, "Sorry")) === "CHAT_CLOSED");

  const c = await makeOrder(juan, store);
  check("cancelled: the customer cancels while pending", code(await setStatus(juan, c, "cancelled", "Changed my mind")) === "ok");
  check("cancelled: ended_at is set", !!(await endedAt(c)));
  check("cancelled: the vendor can still send", code(await send(vendor, c, "No problem")) === "ok");
  await backdate(c, 25);
  check("cancelled: closed after 24 hours", code(await send(juan, c, "hi")) === "CHAT_CLOSED");

  const d = await makeOrder(juan, store);
  must(await setStatus(vendor, d, "accepted"), "accept d");
  must(await setStatus(vendor, d, "cancelled", "No capacity left"), "vendor cancels d");
  check("cancelled by the vendor after accepting: ended_at is set", !!(await endedAt(d)));

  const e = await makeOrder(juan, store, "completed");
  check("an ended order with no ended_at counts as closed", code(await send(juan, e, "hello")) === "CHAT_CLOSED");

  console.log("\nAfter it closed");
  check("the closed order's messages still count as unread until read", (await loadUnread(juan.client)).has(a));
  check("mark_chat_read still works on a closed chat", (await juan.client.rpc("mark_chat_read", { p_order_id: a })).error === null);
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
        const { count: msgs } = await admin.from("messages").select("id", { count: "exact", head: true }).in("order_id", testOrderIds);
        check("cleanup: the test stores, their orders and messages are gone", count === 0 && msgs === 0, { count, msgs });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
