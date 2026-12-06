// The customer's cart: one Cart per store (Carts), each a list of items with quantities,
// checked out one store at a time (each store's food is its own order). Pure functions (the only
// import is the pure options rules), so scripts/test-orders.ts can unit-test them directly.
// The cart is stored in the browser (see cart-store.ts); place_order() re-checks everything
// and uses database prices.
// Step 10b: an item may carry chosen options. The same product with different options is a
// separate line; each line has a key (lineKey: product id + option ids).
import {
  lineKey,
  selectionProblem,
  unitPrice,
  type ChosenOption,
  type OptionGroup,
} from "./product-options.ts";

// place_order() accepts 1–99 of each item.
export const MIN_QTY = 1;
export const MAX_QTY = 99;

export type CartItem = {
  key: string; // one line per product + options
  productId: string;
  name: string;
  price: number; // last unit price seen (base + option extras); for display only
  emoji: string;
  category: string;
  options: ChosenOption[]; // a copy for showing; place_order() gets only the ids
  qty: number;
};

export type Cart = {
  vendorId: string;
  vendorName: string;
  items: CartItem[];
};

export type CartVendor = { id: string; name: string };
export type NewCartItem = Omit<CartItem, "qty" | "key" | "options"> & { options?: ChosenOption[] };

function toLine(item: NewCartItem, qty: number): CartItem {
  const options = item.options ?? [];
  return { ...item, options, key: lineKey(item.productId, options.map((o) => o.id)), qty };
}

export function clampQty(qty: number): number {
  if (!Number.isFinite(qty)) return MIN_QTY;
  return Math.min(MAX_QTY, Math.max(MIN_QTY, Math.round(qty)));
}

// Adds qty of an item (a product with its chosen options) to ONE store's cart. Returns
// "OTHER_VENDOR" when that cart holds another vendor's food (the app uses addToCarts(),
// which always picks the store's own cart). Adding the same
// product with the same options adds up, up to MAX_QTY; other options make a new line.
export function addItem(
  cart: Cart | null,
  vendor: CartVendor,
  item: NewCartItem,
  qty: number,
): Cart | "OTHER_VENDOR" {
  const n = clampQty(qty);
  const line = toLine(item, n);
  if (!cart || cart.items.length === 0) {
    return { vendorId: vendor.id, vendorName: vendor.name, items: [line] };
  }
  if (cart.vendorId !== vendor.id) return "OTHER_VENDOR";
  const existing = cart.items.find((i) => i.key === line.key);
  const items = existing
    ? cart.items.map((i) =>
        // Same line: newest name/price, but keep the options as first shown.
        i.key === line.key ? { ...line, options: i.options, qty: clampQty(i.qty + n) } : i,
      )
    : [...cart.items, line];
  return { ...cart, vendorName: vendor.name, items };
}

// A new cart with only this item.
export function newCartWith(vendor: CartVendor, item: NewCartItem, qty: number): Cart {
  return addItem(null, vendor, item, qty) as Cart;
}

// `key` is the line's key (CartItem.key).
export function setItemQty(cart: Cart, key: string, qty: number): Cart {
  return {
    ...cart,
    items: cart.items.map((i) => (i.key === key ? { ...i, qty: clampQty(qty) } : i)),
  };
}

// Removes a line. Returns null when the cart becomes empty.
export function removeItem(cart: Cart, key: string): Cart | null {
  const items = cart.items.filter((i) => i.key !== key);
  return items.length ? { ...cart, items } : null;
}

// How many of one product are in the cart, over all its lines.
export function productQty(cart: Cart | null, productId: string): number {
  return cart ? cart.items.filter((i) => i.productId === productId).reduce((n, i) => n + i.qty, 0) : 0;
}

// Updates names and prices (base price + option extras) to what the database says now.
// `options` are the current options of the cart's products; an option missing from it is
// left as it was (cartProblems() reports it).
export function refreshItems(
  cart: Cart,
  current: { id: string; name: string; price: number; emoji: string; category: string }[],
  options: ChosenOption[] = [],
): { cart: Cart; changed: boolean } {
  let changed = false;
  const items = cart.items.map((i) => {
    const p = current.find((c) => c.id === i.productId);
    if (!p) return i;
    const opts = i.options.map((o) => {
      const now = options.find((x) => x.id === o.id);
      return now && (now.name !== o.name || now.extra !== o.extra || now.group !== o.group) ? now : o;
    });
    const price = unitPrice(p.price, opts);
    const same =
      price === i.price &&
      p.name === i.name &&
      p.emoji === i.emoji &&
      p.category === i.category &&
      opts.every((o, n) => o === i.options[n]);
    if (same) return i;
    changed = true;
    return { ...i, name: p.name, price, emoji: p.emoji, category: p.category, options: opts };
  });
  return { cart: changed ? { ...cart, items } : cart, changed };
}

export function cartCount(cart: Cart | null): number {
  return cart ? cart.items.reduce((n, i) => n + i.qty, 0) : 0;
}

// Money is added up in centavos so 0.1 + 0.2 style errors never show.
const cents = (amount: number) => Math.round(amount * 100);

export function cartSubtotal(cart: Cart | null): number {
  if (!cart) return 0;
  return cart.items.reduce((sum, i) => sum + cents(i.price) * i.qty, 0) / 100;
}

export function orderTotal(subtotal: number, deliveryFee: number): number {
  return (cents(subtotal) + cents(deliveryFee)) / 100;
}

// The items as place_order() expects them: product ids, quantities and option ids only.
export function orderItems(cart: Cart): { product_id: string; qty: number; options: string[] }[] {
  return cart.items.map((i) => ({ product_id: i.productId, qty: i.qty, options: i.options.map((o) => o.id) }));
}

// Checks a value read back from storage. Anything malformed counts as "no cart".
// Carts saved before Step 10b have no options and no key: they read back as lines without
// options.
export function parseCart(value: unknown): Cart | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Record<string, unknown>;
  if (typeof c.vendorId !== "string" || typeof c.vendorName !== "string" || !Array.isArray(c.items)) {
    return null;
  }
  const items: CartItem[] = [];
  for (const raw of c.items) {
    if (!raw || typeof raw !== "object") return null;
    const i = raw as Record<string, unknown>;
    if (
      typeof i.productId !== "string" ||
      typeof i.name !== "string" ||
      typeof i.price !== "number" ||
      typeof i.emoji !== "string" ||
      typeof i.category !== "string" ||
      typeof i.qty !== "number"
    ) {
      return null;
    }
    const options: ChosenOption[] = [];
    if (i.options !== undefined) {
      if (!Array.isArray(i.options)) return null;
      for (const o of i.options as Record<string, unknown>[]) {
        if (
          !o ||
          typeof o.id !== "string" ||
          typeof o.group !== "string" ||
          typeof o.name !== "string" ||
          typeof o.extra !== "number"
        ) {
          return null;
        }
        options.push({ id: o.id, group: o.group, name: o.name, extra: o.extra });
      }
    }
    const line = toLine(
      { productId: i.productId, name: i.name, price: i.price, emoji: i.emoji, category: i.category, options },
      clampQty(i.qty),
    );
    // The same line twice (should not happen) is merged.
    const same = items.find((x) => x.key === line.key);
    if (same) same.qty = clampQty(same.qty + line.qty);
    else items.push(line);
  }
  return items.length ? { vendorId: c.vendorId, vendorName: c.vendorName, items } : null;
}

// --- Several stores: one Cart per store, each checked out as its own order ---
// The customer can keep food from several stores; each store's food is a separate order
// (its own fee, minimum, ready time and pickup place), placed one store at a time.

// Newest store first; at most one Cart per store; never an empty Cart.
export type Carts = Cart[];

export function cartOf(carts: Carts, vendorId: string | null | undefined): Cart | null {
  return (vendorId && carts.find((c) => c.vendorId === vendorId)) || null;
}

// Adds food to that store's cart, or starts a cart for the store at the top of the list.
export function addToCarts(carts: Carts, vendor: CartVendor, item: NewCartItem, qty: number): Carts {
  const current = cartOf(carts, vendor.id);
  // The same store: addItem() never says OTHER_VENDOR here.
  const next = addItem(current, vendor, item, qty) as Cart;
  return current ? carts.map((c) => (c === current ? next : c)) : [next, ...carts];
}

// Changes one store's cart (quantity, remove a line, refresh). A cart that becomes empty
// (null) is dropped. Other stores' carts stay the same objects.
export function updateCart(carts: Carts, vendorId: string, change: (cart: Cart) => Cart | null): Carts {
  return carts.flatMap((c) => {
    if (c.vendorId !== vendorId) return [c];
    const next = change(c);
    return next && next.items.length ? [next] : [];
  });
}

export function removeCart(carts: Carts, vendorId: string): Carts {
  return carts.filter((c) => c.vendorId !== vendorId);
}

export function cartsCount(carts: Carts): number {
  return carts.reduce((n, c) => n + cartCount(c), 0);
}

export function cartsSubtotal(carts: Carts): number {
  return carts.reduce((sum, c) => sum + cents(cartSubtotal(c)), 0) / 100;
}

// Checks a value read back from storage: a list of carts, or one cart saved before carts
// could hold several stores. A broken store's cart is dropped and the others kept; two
// carts for the same store (should not happen) are merged.
export function parseCarts(value: unknown): Carts {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const carts: Carts = [];
  for (const raw of list) {
    const cart = parseCart(raw);
    if (!cart) continue;
    const same = carts.findIndex((c) => c.vendorId === cart.vendorId);
    if (same < 0) {
      carts.push(cart);
      continue;
    }
    let merged = carts[same];
    for (const line of cart.items) merged = addItem(merged, { id: merged.vendorId, name: merged.vendorName }, line, line.qty) as Cart;
    carts[same] = merged;
  }
  return carts;
}

// --- Is the cart still orderable? (checked against fresh data before checkout) ---

export type CartVendorState = {
  name: string;
  min_order: number;
  // From vendorStatus(): "open" | "preorder" | "full" | "closed_now" | "closed"
  status: string;
};

export type CartProblems = {
  // Messages that stop checkout (store closed, item gone, below minimum...).
  blocking: string[];
  // Per line (CartItem.key): why it can't be ordered.
  items: Record<string, string>;
  // How much more food is needed to reach the minimum order (0 when reached).
  shortBy: number;
};

export const STORE_GONE_MESSAGE =
  "This store is no longer available on Klows. Clear your cart to order from another store.";

export function cartProblems(
  cart: Cart,
  vendor: CartVendorState | null,
  products: { id: string; vendor_id: string; is_available: boolean }[],
  statusWhy: Record<string, string>,
  // The current option groups of the cart's products (none = the product has no options).
  groups: Map<string, OptionGroup[]> = new Map(),
): CartProblems {
  const blocking: string[] = [];
  const items: Record<string, string> = {};
  if (!vendor) {
    // Removed, or (Step 17) suspended by Klows: get_vendor() returns nothing for both.
    return { blocking: [STORE_GONE_MESSAGE], items, shortBy: 0 };
  }
  // Step 21: a store taking pre-orders doesn't block; checkout asks for a time later today.
  if (vendor.status !== "open" && vendor.status !== "preorder") {
    blocking.push(statusWhy[vendor.status] || "This store isn't taking orders right now.");
  }

  let bad = 0;
  for (const i of cart.items) {
    const p = products.find((x) => x.id === i.productId && x.vendor_id === cart.vendorId);
    if (!p) {
      items[i.key] = "No longer on the menu";
    } else if (!p.is_available) {
      items[i.key] = "Not available now";
    } else {
      const problem = selectionProblem(groups.get(i.productId) ?? [], i.options.map((o) => o.id));
      if (!problem) continue;
      items[i.key] =
        problem.code === "OPTION_UNAVAILABLE" && problem.group
          ? `Your ${problem.group.toLowerCase()} choice isn't available now`
          : "The choices changed. Remove it and add it again";
    }
    bad++;
  }
  if (bad > 0) {
    blocking.push(
      bad === 1
        ? "One item in your cart can't be ordered right now. Remove it to continue."
        : `${bad} items in your cart can't be ordered right now. Remove them to continue.`,
    );
  }

  const shortBy = Math.max(0, (cents(vendor.min_order) - cents(cartSubtotal(cart))) / 100);
  return { blocking, items, shortBy };
}
