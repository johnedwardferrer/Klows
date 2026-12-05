// Product options test (Step 10b). Run with: npm run test:options
//
// Part 1 (unit): the choice rules, defaults, line keys and prices (src/lib/product-options.ts),
//   cart lines with options and carts saved before options (src/lib/cart.ts), the vendor
//   editor checks, and the new error messages (src/lib/orders.ts).
// Part 2 (database): option tables and RLS, set_product_options(), and place_order() with
//   options (missing required choice, an option from another product, too many choices,
//   unavailable options, a required group with nothing available, the right total and the
//   copy saved on the order, items without an "options" key), plus vendor_orders() /
//   customer_orders() returning the options.
//   Uses ONLY its own throwaway users and store (@klows-optiontest.test), never the seeded
//   demo stores. Everything it creates is deleted at the end, even when a check fails.
//   SUPABASE_SECRET_KEY is used only for setup and cleanup.

import { isDeepStrictEqual } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { testSignIn } from "./test-session.ts";
import { addItem, cartProblems, cartSubtotal, orderItems, parseCart, refreshItems, removeItem, setItemQty, type Cart } from "../src/lib/cart.ts";
import { itemSummary, parseOptionDetail, placeOrderMessage, toPlaceOrderCode } from "../src/lib/orders.ts";
import {
  OPTION_GROUP_COLUMNS,
  blockedGroup,
  checkGroup,
  checkGroups,
  chooseText,
  chosenOptions,
  defaultChoice,
  lineKey,
  move,
  optionsText,
  parseExtra,
  selectionProblem,
  toGroups,
  toggleChoice,
  unitPrice,
  type GroupDraft,
  type OptionGroup,
} from "../src/lib/product-options.ts";
import { localParts } from "../src/lib/serve-time.ts";
import { PRODUCT_COLUMNS, customerProduct, numericProduct, type ProductRow } from "../src/lib/vendors.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !publishableKey || !secretKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local",
  );
  process.exit(1);
}

const DOMAIN = "@klows-optiontest.test";
// Never touch demo accounts: this script deletes every user with DOMAIN at the end.
if (!DOMAIN.startsWith("@klows-optiontest.")) throw new Error("Unsafe test domain");
const PASSWORD = `Test-${crypto.randomUUID()}`;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secretKey, noSession);
// Far from the demo stores (the ocean), so it never shows up near them.
const SPOT = { lat: -41, lng: -31 };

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

const SIZE: OptionGroup = {
  id: "g-size",
  name: "Size",
  kind: "one",
  required: true,
  max_choices: null,
  options: [
    { id: "o-reg", name: "Regular", extra_price: 0, is_available: true },
    { id: "o-large", name: "Large", extra_price: 20, is_available: true },
  ],
};
const SUGAR: OptionGroup = {
  id: "g-sugar",
  name: "Sugar level",
  kind: "one",
  required: false,
  max_choices: null,
  options: [
    { id: "o-less", name: "Less sugar", extra_price: 0, is_available: true },
    { id: "o-none", name: "No sugar", extra_price: 0, is_available: true },
  ],
};
const ADDONS: OptionGroup = {
  id: "g-add",
  name: "Add-ons",
  kind: "many",
  required: false,
  max_choices: 2,
  options: [
    { id: "o-shot", name: "Extra shot", extra_price: 15, is_available: true },
    { id: "o-cream", name: "Sea salt cream", extra_price: 20.5, is_available: true },
    { id: "o-jelly", name: "Coffee jelly", extra_price: 10, is_available: false },
  ],
};
const GROUPS = [SIZE, SUGAR, ADDONS];

function unitTests() {
  console.log("Choice rules");
  check("no choice for a required group: OPTION_REQUIRED (Size)", JSON.stringify(selectionProblem(GROUPS, [])) === JSON.stringify({ code: "OPTION_REQUIRED", group: "Size" }));
  check("a valid choice has no problem", selectionProblem(GROUPS, ["o-large", "o-shot"]) === null);
  check("two in a 'one' group: TOO_MANY_OPTIONS (max 1)", selectionProblem(GROUPS, ["o-reg", "o-large"])?.code === "TOO_MANY_OPTIONS" && selectionProblem(GROUPS, ["o-reg", "o-large"])?.max === 1);
  const oneAddOn = [SIZE, { ...ADDONS, max_choices: 1 }];
  check("above max_choices in a 'many' group: TOO_MANY_OPTIONS (max 1)", selectionProblem(oneAddOn, ["o-reg", "o-shot", "o-cream"])?.code === "TOO_MANY_OPTIONS" && selectionProblem(oneAddOn, ["o-reg", "o-shot", "o-cream"])?.max === 1);
  check("an option of another product: OPTION_NOT_FOUND", selectionProblem(GROUPS, ["o-reg", "x-other"])?.code === "OPTION_NOT_FOUND");
  check("an unavailable option: OPTION_UNAVAILABLE (Add-ons)", JSON.stringify(selectionProblem(GROUPS, ["o-reg", "o-jelly"])) === JSON.stringify({ code: "OPTION_UNAVAILABLE", group: "Add-ons" }));
  const noSize = { ...SIZE, options: SIZE.options.map((o) => ({ ...o, is_available: false })) };
  check("a required group with nothing available blocks the product", blockedGroup([noSize, ADDONS]) === "Size" && selectionProblem([noSize], [])?.code === "OPTION_UNAVAILABLE");
  check("an optional group with nothing available doesn't block", blockedGroup([{ ...SUGAR, options: SUGAR.options.map((o) => ({ ...o, is_available: false })) }]) === null);
  check("no groups: no problem, nothing blocked", selectionProblem([], []) === null && blockedGroup([]) === null);

  console.log("\nDefaults and tapping");
  check("pre-selects the first free available option of a required 'one' group only", JSON.stringify(defaultChoice(GROUPS)) === JSON.stringify(["o-reg"]));
  const regOff = { ...SIZE, options: [{ ...SIZE.options[0], is_available: false }, SIZE.options[1]] };
  check("no free available option: nothing pre-selected", defaultChoice([regOff]).length === 0);
  check("required + 'many' groups are not pre-selected", defaultChoice([{ ...ADDONS, required: true }]).length === 0);
  let c = defaultChoice(GROUPS);
  c = toggleChoice(GROUPS, c, "g-size", "o-large");
  check("'one': picking another replaces the choice", JSON.stringify(c) === JSON.stringify(["o-large"]));
  check("'one' required: tapping the picked option keeps it", JSON.stringify(toggleChoice(GROUPS, c, "g-size", "o-large")) === JSON.stringify(["o-large"]));
  c = toggleChoice(GROUPS, c, "g-sugar", "o-less");
  check("'one' optional: tapping the picked option clears it", !toggleChoice(GROUPS, c, "g-sugar", "o-less").includes("o-less"));
  c = toggleChoice(GROUPS, c, "g-add", "o-shot");
  c = toggleChoice(GROUPS, c, "g-add", "o-cream");
  check("'many': adds up to max_choices", c.includes("o-shot") && c.includes("o-cream"));
  const three = [SIZE, { ...ADDONS, options: [...ADDONS.options.slice(0, 2), { id: "o-milk", name: "Oat milk", extra_price: 25, is_available: true }] }];
  check("'many': a third is refused at max 2", !toggleChoice(three, c, "g-add", "o-milk").includes("o-milk"));
  check("'many': tapping a picked one removes it", !toggleChoice(GROUPS, c, "g-add", "o-shot").includes("o-shot"));
  check("an unavailable option can't be picked", JSON.stringify(toggleChoice(GROUPS, ["o-reg"], "g-add", "o-jelly")) === JSON.stringify(["o-reg"]));

  console.log("\nPrices, keys and text");
  const opts = chosenOptions(GROUPS, ["o-shot", "o-large"]);
  check("chosen options come in the vendor's order", opts.map((o) => o.name).join() === "Large,Extra shot");
  check("unit price = base + extras (60 + 20 + 15 = 95)", unitPrice(60, opts) === 95);
  check("extras with centavos add up exactly", unitPrice(0.1, [{ extra: 0.2 }, { extra: 20.5 }]) === 20.8);
  check("line key: same options in any order give the same key", lineKey("p", ["b", "a"]) === lineKey("p", ["a", "b"]) && lineKey("p", []) === "p");
  check("options text", optionsText(opts) === "Large · Extra shot");
  check("hint text: 'Choose a size' / 'Choose an extra' / 'Choose your add-ons'", chooseText("Size") === "Choose a size" && chooseText("Extra") === "Choose an extra" && chooseText("Add-ons") === "Choose your add-ons" && chooseText("Glass") === "Choose a glass");

  console.log("\nCart lines");
  const store = { id: "v1", name: "Test Store" };
  const coffee = { productId: "p-coffee", name: "Iced Coffee", emoji: "🥤", category: "drinks" };
  const large = chosenOptions(GROUPS, ["o-large", "o-shot"]);
  const regular = chosenOptions(GROUPS, ["o-reg"]);
  let cart = addItem(null, store, { ...coffee, price: unitPrice(60, large), options: large }, 1) as Cart;
  cart = addItem(cart, store, { ...coffee, price: unitPrice(60, regular), options: regular }, 2) as Cart;
  check("same product, other options: a separate line", cart.items.length === 2);
  cart = addItem(cart, store, { ...coffee, price: unitPrice(60, large), options: [...large].reverse() }, 1) as Cart;
  check("same product, same options: adds up", cart.items.length === 2 && cart.items[0].qty === 2);
  check("subtotal uses each line's unit price (2×95 + 2×60 = 310)", cartSubtotal(cart) === 310);
  check("quantity changes only that line", setItemQty(cart, cart.items[1].key, 5).items.map((i) => i.qty).join() === "2,5");
  check("removing one line keeps the other", removeItem(cart, cart.items[0].key)?.items.length === 1);
  check(
    "items sent as ids only (product, qty, option ids)",
    JSON.stringify(orderItems(cart)) ===
      JSON.stringify([
        { product_id: "p-coffee", qty: 2, options: ["o-large", "o-shot"] },
        { product_id: "p-coffee", qty: 2, options: ["o-reg"] },
      ]),
  );
  check("a saved cart with options reads back the same", isDeepStrictEqual(parseCart(JSON.parse(JSON.stringify(cart))), cart));
  const old = { vendorId: "v1", vendorName: "Old", items: [{ productId: "p-rice", name: "Adobo", price: 120, emoji: "🍛", category: "rice", qty: 2 }] };
  const oldCart = parseCart(old);
  check("a cart saved before options still works (no options, key = product id)", oldCart?.items[0].key === "p-rice" && oldCart.items[0].options.length === 0 && oldCart.items[0].qty === 2);
  check("an old cart sends options: []", JSON.stringify(orderItems(oldCart!)) === JSON.stringify([{ product_id: "p-rice", qty: 2, options: [] }]));
  check("broken saved options count as no cart", parseCart({ ...old, items: [{ ...old.items[0], options: [{ id: 1 }] }] }) === null);
  const refreshed = refreshItems(cart, [{ id: "p-coffee", name: "Iced Coffee", price: 65, emoji: "🥤", category: "drinks" }], [
    { id: "o-large", group: "Size", name: "Large", extra: 25 },
  ]);
  check("refresh: new base price and option extra update the unit price (65 + 25 + 15 = 105)", refreshed.changed && refreshed.cart.items[0].price === 105 && refreshed.cart.items[1].price === 65);
  const products = [{ id: "p-coffee", vendor_id: "v1", is_available: true }];
  const groupsMap = new Map([["p-coffee", GROUPS]]);
  check("cart check: valid options, nothing blocking", cartProblems(cart, { name: "S", min_order: 0, status: "open" }, products, {}, groupsMap).blocking.length === 0);
  const offLarge = new Map([["p-coffee", [{ ...SIZE, options: [SIZE.options[0], { ...SIZE.options[1], is_available: false }] }, SUGAR, ADDONS]]]);
  const prob = cartProblems(cart, { name: "S", min_order: 0, status: "open" }, products, {}, offLarge);
  check("cart check: an option switched off blocks only that line", prob.blocking.length === 1 && !!prob.items[cart.items[0].key] && !prob.items[cart.items[1].key], prob);
  const newRequired = new Map([["p-coffee", [...GROUPS, { ...SUGAR, id: "g-new", name: "Ice", required: true }]]]);
  check("cart check: a new required group blocks the line", Object.keys(cartProblems(cart, { name: "S", min_order: 0, status: "open" }, products, {}, newRequired).items).length === 2);

  console.log("\nVendor editor checks");
  const draft: GroupDraft = {
    name: " Size ",
    kind: "one",
    required: true,
    max_choices: 1,
    options: [
      { name: "Regular", extra_price: "", is_available: true },
      { name: "Large", extra_price: "₱20", is_available: true },
    ],
  };
  const ok = checkGroup(draft);
  check("a good group passes, empty extra = 0, ₱ accepted", ok.ok && ok.value.name === "Size" && ok.value.options[0].extra_price === 0 && ok.value.options[1].extra_price === 20 && ok.value.max_choices === null);
  const bad = checkGroup({ ...draft, name: "", options: [] });
  check("no name and no options: both errors", !bad.ok && !!bad.errors.name && !!bad.errors.options);
  const badRows = checkGroup({ ...draft, options: [{ name: "Regular", extra_price: "abc", is_available: true }, { name: "regular", extra_price: "", is_available: true }] });
  check("bad extra price and a repeated option are marked per row", !badRows.ok && !!badRows.errors.rows?.[0] && !!badRows.errors.rows?.[1]);
  check("'many' needs max choices from 1 to the number of options", !checkGroup({ ...draft, kind: "many", max_choices: 3 }).ok && checkGroup({ ...draft, kind: "many", max_choices: 2 }).ok);
  check("13 options are too many", !checkGroup({ ...draft, options: Array.from({ length: 13 }, (_, i) => ({ name: `O${i}`, extra_price: "", is_available: true })) }).ok);
  check("7 groups are too many", !checkGroups(Array.from({ length: 7 }, (_, i) => ({ ...draft, name: `G${i}` }))).ok);
  check("two groups with the same name are refused", !checkGroups([draft, { ...draft }]).ok);
  check("a non-list is refused", !checkGroups("x").ok);
  check("parseExtra: '' = 0, '15.50' ok, '1.234' and '-5' refused", parseExtra("") === 0 && parseExtra("15.50") === 15.5 && parseExtra("1.234") === null && parseExtra("-5") === null);
  check("move up/down and at the ends", move([1, 2, 3], 2, -1).join() === "1,3,2" && move([1, 2, 3], 0, -1).join() === "1,2,3");

  console.log("\nMessages and product rows");
  const msg = (code: string, details?: string) =>
    placeOrderMessage(toPlaceOrderCode(code), { vendorName: "S", minOrder: 0, subtotal: 0, option: parseOptionDetail(details) });
  check("OPTION_REQUIRED: 'Choose a size for Iced Coffee'", msg("OPTION_REQUIRED", '{"product":"Iced Coffee","group":"Size"}').startsWith("Choose a size for Iced Coffee."));
  check("TOO_MANY_OPTIONS names the max", /up to 2 in "Add-ons"/.test(msg("TOO_MANY_OPTIONS", '{"product":"Iced Coffee","group":"Add-ons","max":2}')));
  check("OPTION_UNAVAILABLE and OPTION_NOT_FOUND have messages", /isn't available/.test(msg("OPTION_UNAVAILABLE", '{"product":"X","group":"Size"}')) && /have changed/.test(msg("OPTION_NOT_FOUND", '{"product":"X"}')));
  check("bad details still give a message", /Choose the options/.test(msg("OPTION_REQUIRED", "not json")));
  check("order summary shows options", itemSummary([{ product_id: null, name: "Iced Coffee", price: 95, qty: 1, options: [{ group: "Size", name: "Large", extra_price: 20 }, { group: "Add-ons", name: "Extra shot", extra_price: 15 }] }]) === "1× Iced Coffee (Large, Extra shot)");
  const row: ProductRow = { id: "p", vendor_id: "v", name: "P", description: null, price: 60, category: "drinks", emoji: "🥤", photo_url: null, is_available: true, popular: false, option_groups: [{ name: "Size", required: true, sort_order: 1, options: [{ is_available: false }] }] };
  check("product row: has_options, options_blocked = Size", numericProduct(row).has_options && numericProduct(row).options_blocked === "Size" && numericProduct(row).is_available);
  check("customers see that product as unavailable", customerProduct(row).is_available === false);
  check("a product without groups has no options", numericProduct({ ...row, option_groups: [] }).has_options === false && customerProduct({ ...row, option_groups: [] }).is_available);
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
        // FK cascades remove the profile, store, hours, products, options and orders.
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

const testStoreIds: string[] = [];

async function databaseTests() {
  await deleteTestUsers(); // leftovers from a run that was killed

  // Open all day in UTC: 00:00–23:59 every day, prep 0 so ASAP is always inside the hours
  // (except in the last minutes before midnight UTC, which the script avoids).
  const TZ = "UTC";
  const local = localParts(new Date(), TZ);
  if (local.seconds > 23 * 3600 + 40 * 60) throw new Error("Too close to midnight UTC; run again in a few minutes");

  const vendor = await makeUser("vendor", "vendor");
  const other = await makeUser("othervendor", "vendor");
  const customer = await makeUser("customer", "customer");

  const store = must(
    await admin
      .from("vendors")
      .insert({
        owner_id: vendor.id,
        name: "Option Test Cafe",
        country_code: "NZ",
        timezone: TZ,
        location: `SRID=4326;POINT(${SPOT.lng} ${SPOT.lat})`,
        offers_pickup: true,
        offers_delivery: false,
        delivery_fee: 0,
        min_order: 0,
        prep_minutes: 0,
        is_open: true,
        daily_capacity: 50,
      })
      .select("id")
      .single(),
    "insert store",
  );
  testStoreIds.push(store.id);
  must(
    await admin.from("operating_hours").insert(
      [0, 1, 2, 3, 4, 5, 6].map((d) => ({ vendor_id: store.id, day_of_week: d, opens: "00:00", closes: "23:59" })),
    ),
    "insert hours",
  );
  const otherStore = must(
    await admin
      .from("vendors")
      .insert({ owner_id: other.id, name: "Other Option Store", country_code: "NZ", timezone: TZ, location: `SRID=4326;POINT(${SPOT.lng} ${SPOT.lat + 0.01})`, is_open: true })
      .select("id")
      .single(),
    "insert other store",
  );
  testStoreIds.push(otherStore.id);

  const mkProduct = async (vendorClient: SupabaseClient, vendorId: string, name: string, price: number) =>
    must(
      await vendorClient.from("products").insert({ vendor_id: vendorId, name, price, category: "drinks", emoji: "🥤" }).select("id").single(),
      `insert ${name}`,
    ).id as string;
  const coffeeId = await mkProduct(vendor.client, store.id, "Iced Coffee", 60);
  const teaId = await mkProduct(vendor.client, store.id, "Iced Tea", 30);
  const plainId = await mkProduct(vendor.client, store.id, "Plain Water", 15);
  const otherId = await mkProduct(other.client, otherStore.id, "Other Coffee", 50);

  console.log("\nset_product_options and RLS");
  const coffeeGroups = [
    { name: "Size", kind: "one", required: true, max_choices: null, options: [{ name: "Regular", extra_price: 0, is_available: true }, { name: "Large", extra_price: 20, is_available: true }] },
    { name: "Sugar level", kind: "one", required: true, max_choices: null, options: [{ name: "Regular", extra_price: 0, is_available: true }, { name: "Less sugar", extra_price: 0, is_available: true }] },
    { name: "Add-ons", kind: "many", required: false, max_choices: 2, options: [{ name: "Extra shot", extra_price: 15, is_available: true }, { name: "Sea salt cream", extra_price: 20, is_available: true }, { name: "Coffee jelly", extra_price: 10, is_available: true }] },
  ];
  const set = (client: SupabaseClient, productId: string, groups: unknown) =>
    client.rpc("set_product_options", { p_product_id: productId, p_groups: groups });
  const saved = await set(vendor.client, coffeeId, coffeeGroups);
  check("the vendor saves 3 groups", !saved.error, saved.error?.message);
  const load = async (client: SupabaseClient, productId: string) =>
    toGroups(must(await client.from("option_groups").select(OPTION_GROUP_COLUMNS).eq("product_id", productId), "load groups") as Parameters<typeof toGroups>[0]);
  let groups = await load(customer.client, coffeeId);
  check("a customer can read them, in the vendor's order", groups.map((g) => g.name).join() === "Size,Sugar level,Add-ons" && groups[2].options.map((o) => o.name).join() === "Extra shot,Sea salt cream,Coffee jelly");
  const opt = (g: string, o: string) => groups.find((x) => x.name === g)!.options.find((x) => x.name === o)!.id;
  const largeId = opt("Size", "Large");
  const shotId = opt("Add-ons", "Extra shot");

  const otherTry = await set(other.client, coffeeId, []);
  check("another vendor can't change them (PRODUCT_NOT_FOUND)", otherTry.error?.message === "PRODUCT_NOT_FOUND", otherTry.error?.message);
  const custTry = await set(customer.client, coffeeId, []);
  check("a customer can't change them", custTry.error?.message === "PRODUCT_NOT_FOUND", custTry.error?.message);
  const directUpdate = await other.client.from("options").update({ extra_price: 0 }).eq("id", largeId).select("id");
  check("another vendor's direct update changes nothing (RLS)", !directUpdate.error && (directUpdate.data ?? []).length === 0, directUpdate);
  const directInsert = await customer.client.from("option_groups").insert({ product_id: coffeeId, name: "Hack", kind: "one" });
  check("a customer can't insert a group (RLS)", !!directInsert.error);
  const anon = createClient(url!, publishableKey!, noSession);
  const anonRead = await anon.from("options").select("id").limit(1);
  check("logged-out users can't read options", !!anonRead.error || (anonRead.data ?? []).length === 0);

  // Edit: rename, reorder, drop "Coffee jelly", add "Oat milk"; ids that stay are kept.
  const edited = groups.map((g) => ({
    id: g.id,
    name: g.name === "Sugar level" ? "Sweetness" : g.name,
    kind: g.kind,
    required: g.required,
    max_choices: g.max_choices,
    options: g.options.filter((o) => o.name !== "Coffee jelly").map((o) => ({ id: o.id, name: o.name, extra_price: o.extra_price, is_available: o.is_available })),
  }));
  edited[2].options.push({ name: "Oat milk", extra_price: 25, is_available: true } as (typeof edited)[number]["options"][number]);
  [edited[1], edited[2]] = [edited[2], edited[1]];
  const editRes = await set(vendor.client, coffeeId, edited);
  check("editing saves", !editRes.error, editRes.error?.message);
  groups = await load(vendor.client, coffeeId);
  check("renamed and reordered", groups.map((g) => g.name).join() === "Size,Add-ons,Sweetness");
  check("kept ids stay the same", opt("Size", "Large") === largeId && opt("Add-ons", "Extra shot") === shotId);
  check("removed option is gone, new one added", groups[1].options.map((o) => o.name).join() === "Extra shot,Sea salt cream,Oat milk");
  const stolen = await set(vendor.client, teaId, [{ id: groups[0].id, name: "Size", kind: "one", required: true, max_choices: null, options: [{ name: "X", extra_price: 0, is_available: true }] }]);
  check("a group id from another product is refused (INVALID_OPTIONS)", stolen.error?.message === "INVALID_OPTIONS", stolen.error?.message);
  const bads: [string, unknown][] = [
    ["not a list", { a: 1 }],
    ["no options", [{ name: "Size", kind: "one", required: true, options: [] }]],
    ["'many' without max_choices", [{ name: "A", kind: "many", required: false, options: [{ name: "x", extra_price: 0, is_available: true }] }]],
    ["max_choices above the number of options", [{ name: "A", kind: "many", required: false, max_choices: 2, options: [{ name: "x", extra_price: 0, is_available: true }] }]],
    ["negative extra price", [{ name: "A", kind: "one", required: false, options: [{ name: "x", extra_price: -1, is_available: true }] }]],
    ["3 decimals", [{ name: "A", kind: "one", required: false, options: [{ name: "x", extra_price: 1.234, is_available: true }] }]],
    ["7 groups", Array.from({ length: 7 }, (_, i) => ({ name: `G${i}`, kind: "one", required: false, options: [{ name: "x", extra_price: 0, is_available: true }] }))],
  ];
  for (const [what, payload] of bads) {
    const r = await set(vendor.client, teaId, payload);
    check(`refused: ${what}`, r.error?.message === "INVALID_OPTIONS", r.error?.message);
  }
  const teaAfter = await load(vendor.client, teaId);
  check("a refused save changes nothing", teaAfter.length === 0);
  must(await set(vendor.client, teaId, [{ name: "Size", kind: "one", required: true, max_choices: null, options: [{ name: "Small", extra_price: 0, is_available: false }, { name: "Big", extra_price: 10, is_available: false }] }]), "tea options");
  must(await set(other.client, otherId, [{ name: "Size", kind: "one", required: false, max_choices: null, options: [{ name: "Big", extra_price: 5, is_available: true }] }]), "other options");
  const otherOptionId = (await load(other.client, otherId))[0].options[0].id;

  // Product rows as Browse/Home load them.
  const rows = must(await customer.client.from("products").select(PRODUCT_COLUMNS).in("id", [coffeeId, teaId, plainId]), "product rows") as ProductRow[];
  const byId = (id: string) => customerProduct(rows.find((r) => r.id === id)!);
  check("products load has_options", byId(coffeeId).has_options && !byId(plainId).has_options);
  check("required group with nothing available: product shows unavailable", byId(teaId).is_available === false && byId(teaId).options_blocked === "Size" && byId(coffeeId).is_available);

  console.log("\nplace_order with options");
  const order = async (items: unknown) => {
    const placed = await customer.client.rpc("place_order", { p_vendor_id: store.id, p_fulfillment: "pickup", p_items: items });
    // Step 20: cancel each placed order at once (its items and prices stay), so this customer
    // never has more than 2 waiting (TOO_MANY_PENDING).
    if (!placed.error) {
      const cancelled = await customer.client.rpc("update_order_status", { p_order_id: Number(placed.data), p_new_status: "cancelled", p_reason: null });
      if (cancelled.error) throw new Error(`cancel order: ${cancelled.error.message}`);
    }
    return placed;
  };
  const err = async (items: unknown) => {
    const r = await order(items);
    return { code: r.error?.message, detail: parseOptionDetail(r.error?.details) };
  };
  let e = await err([{ product_id: coffeeId, qty: 1, options: [] }]);
  check("missing required choice: OPTION_REQUIRED for Size of Iced Coffee", e.code === "OPTION_REQUIRED" && e.detail?.group === "Size" && e.detail?.product === "Iced Coffee", e);
  e = await err([{ product_id: coffeeId, qty: 1 }]);
  check("no \"options\" key = no options (OPTION_REQUIRED, not INVALID_ITEMS)", e.code === "OPTION_REQUIRED", e);
  const plainNoKey = await order([{ product_id: plainId, qty: 2 }]);
  check("old-style item without \"options\" still orders a product with no options", !plainNoKey.error, plainNoKey.error?.message);
  const plainNull = await order([{ product_id: plainId, qty: 1, options: null }]);
  check("\"options\": null also counts as none", !plainNull.error, plainNull.error?.message);
  const sweetReg = opt("Sweetness", "Regular");
  e = await err([{ product_id: coffeeId, qty: 1, options: [largeId, sweetReg, otherOptionId] }]);
  check("an option from another product: OPTION_NOT_FOUND", e.code === "OPTION_NOT_FOUND", e);
  e = await err([{ product_id: coffeeId, qty: 1, options: [largeId, opt("Size", "Regular"), sweetReg] }]);
  check("two sizes: TOO_MANY_OPTIONS (max 1)", e.code === "TOO_MANY_OPTIONS" && e.detail?.max === 1 && e.detail?.group === "Size", e);
  e = await err([{ product_id: coffeeId, qty: 1, options: [largeId, sweetReg, shotId, opt("Add-ons", "Sea salt cream"), opt("Add-ons", "Oat milk")] }]);
  check("three add-ons at max 2: TOO_MANY_OPTIONS (max 2)", e.code === "TOO_MANY_OPTIONS" && e.detail?.max === 2, e);
  e = await err([{ product_id: coffeeId, qty: 1, options: ["not-a-uuid"] }]);
  check("a malformed option id: INVALID_ITEMS", e.code === "INVALID_ITEMS", e);
  e = await err([{ product_id: coffeeId, qty: 1, options: "x" }]);
  check("options that aren't a list: INVALID_ITEMS", e.code === "INVALID_ITEMS", e);
  e = await err([{ product_id: teaId, qty: 1, options: [] }]);
  check("required group with nothing available: OPTION_UNAVAILABLE", e.code === "OPTION_UNAVAILABLE" && e.detail?.group === "Size", e);
  must(await admin.from("options").update({ is_available: false }).eq("id", shotId), "switch off extra shot");
  e = await err([{ product_id: coffeeId, qty: 1, options: [largeId, sweetReg, shotId] }]);
  check("an option switched off: OPTION_UNAVAILABLE (Add-ons)", e.code === "OPTION_UNAVAILABLE" && e.detail?.group === "Add-ons", e);
  must(await admin.from("options").update({ is_available: true }).eq("id", shotId), "switch on extra shot");

  // The right total: 2 × (60 + 20 + 15) + 1 × 60 (Regular) + 1 × 15 (water) = 265. The browser
  // never sends prices; an extra "price" field is ignored.
  const good = await order([
    { product_id: coffeeId, qty: 2, options: [shotId, largeId, sweetReg], price: 1 },
    { product_id: coffeeId, qty: 1, options: [opt("Size", "Regular"), sweetReg] },
    { product_id: plainId, qty: 1, options: [] },
  ]);
  check("a valid order with options is placed", !good.error, good.error?.message);
  const orderId = Number(good.data);
  const saved1 = must(await admin.from("orders").select("subtotal, total").eq("id", orderId).single(), "read order");
  check("subtotal and total = 265 (prices from the database)", Number(saved1.subtotal) === 265 && Number(saved1.total) === 265, saved1);
  const items = must(await admin.from("order_items").select("name, price, qty, options").eq("order_id", orderId).order("id"), "read items");
  const large = items.find((i) => i.qty === 2)!;
  check("same product with different options = separate lines", items.length === 3);
  check("unit price saved with extras (95)", Number(large.price) === 95);
  const copied = (large.options as { group: string; name: string; extra_price: number }[])
    .map((o) => `${o.group}:${o.name}:${Number(o.extra_price)}`)
    .join(", ");
  check(
    "options copied in the vendor's order with group and extra price",
    copied === "Size:Large:20, Add-ons:Extra shot:15, Sweetness:Regular:0",
    copied,
  );
  const merged = await order([
    { product_id: coffeeId, qty: 1, options: [largeId, sweetReg] },
    { product_id: coffeeId, qty: 2, options: [sweetReg, largeId, largeId] },
  ]);
  const mergedItems = must(await admin.from("order_items").select("qty, price").eq("order_id", Number(merged.data)), "merged items");
  check("same options in another order (or repeated) are merged into one line", !merged.error && mergedItems.length === 1 && mergedItems[0].qty === 3 && Number(mergedItems[0].price) === 80, mergedItems);

  // Later menu changes never alter the order.
  must(await admin.from("options").update({ name: "Grande", extra_price: 30 }).eq("id", largeId), "rename large");
  const vend = must(await vendor.client.rpc("vendor_orders", { p_order_id: orderId }), "vendor_orders") as { items: { name: string; price: number; options: { name: string }[] }[] }[];
  check("the vendor sees each item's options", vend[0].items.some((i) => i.options.map((o) => o.name).join() === "Large,Extra shot,Regular"));
  check("menu changes later don't change the order", vend[0].items.every((i) => !i.options.some((o) => o.name === "Grande")));
  const cust = must(await customer.client.rpc("customer_orders", { p_order_id: orderId }), "customer_orders") as { items: { options: unknown[] }[] }[];
  check("the customer's order has the options too", cust[0].items.some((i) => i.options.length === 3) && cust[0].items.some((i) => Array.isArray(i.options) && i.options.length === 0));
  const reread = must(await customer.client.from("order_items").select("options").eq("order_id", orderId), "customer reads items");
  check("order_items.options readable by the order's customer", reread.length === 3);

  // Deleting a product removes its groups and options; past orders keep their copy.
  must(await vendor.client.from("products").delete().eq("id", coffeeId), "delete coffee");
  const left = await admin.from("option_groups").select("id", { count: "exact", head: true }).eq("product_id", coffeeId);
  const kept = must(await admin.from("order_items").select("options").eq("order_id", orderId), "items after delete");
  check("deleting the product removes its options; the order keeps its copy", left.count === 0 && kept.some((i) => (i.options as unknown[]).length === 3));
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
        check("cleanup: the test stores, products, options and orders are gone", count === 0, { count });
      }
    } catch (error) {
      failed++;
      console.error("Cleanup failed:", error);
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
  });
