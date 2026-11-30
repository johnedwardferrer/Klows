// The customer's cart: one vendor, a list of items with quantities. Pure functions with no
// imports, so scripts/test-orders.ts can unit-test them directly. The cart is stored in the
// browser (see cart-store.ts); place_order() re-checks everything and uses database prices.

// place_order() accepts 1–99 of each item.
export const MIN_QTY = 1;
export const MAX_QTY = 99;

export type CartItem = {
  productId: string;
  name: string;
  price: number; // last price seen; for display only
  emoji: string;
  category: string;
  qty: number;
};

export type Cart = {
  vendorId: string;
  vendorName: string;
  items: CartItem[];
};

export type CartVendor = { id: string; name: string };
export type NewCartItem = Omit<CartItem, "qty">;

export function clampQty(qty: number): number {
  if (!Number.isFinite(qty)) return MIN_QTY;
  return Math.min(MAX_QTY, Math.max(MIN_QTY, Math.round(qty)));
}

// Adds qty of an item. Returns "OTHER_VENDOR" when the cart holds another vendor's food
// (the UI then asks to start a new cart). Adding to an item already in the cart adds up,
// up to MAX_QTY.
export function addItem(
  cart: Cart | null,
  vendor: CartVendor,
  item: NewCartItem,
  qty: number,
): Cart | "OTHER_VENDOR" {
  const n = clampQty(qty);
  if (!cart || cart.items.length === 0) {
    return { vendorId: vendor.id, vendorName: vendor.name, items: [{ ...item, qty: n }] };
  }
  if (cart.vendorId !== vendor.id) return "OTHER_VENDOR";
  const existing = cart.items.find((i) => i.productId === item.productId);
  const items = existing
    ? cart.items.map((i) =>
        i.productId === item.productId ? { ...i, ...item, qty: clampQty(i.qty + n) } : i,
      )
    : [...cart.items, { ...item, qty: n }];
  return { ...cart, vendorName: vendor.name, items };
}

// A new cart with only this item (after the customer agreed to replace the old cart).
export function newCartWith(vendor: CartVendor, item: NewCartItem, qty: number): Cart {
  return addItem(null, vendor, item, qty) as Cart;
}

export function setItemQty(cart: Cart, productId: string, qty: number): Cart {
  return {
    ...cart,
    items: cart.items.map((i) => (i.productId === productId ? { ...i, qty: clampQty(qty) } : i)),
  };
}

// Removes an item. Returns null when the cart becomes empty.
export function removeItem(cart: Cart, productId: string): Cart | null {
  const items = cart.items.filter((i) => i.productId !== productId);
  return items.length ? { ...cart, items } : null;
}

// Updates names and prices to what the database says now.
export function refreshItems(
  cart: Cart,
  current: { id: string; name: string; price: number; emoji: string; category: string }[],
): { cart: Cart; changed: boolean } {
  let changed = false;
  const items = cart.items.map((i) => {
    const p = current.find((c) => c.id === i.productId);
    if (!p || (p.price === i.price && p.name === i.name && p.emoji === i.emoji && p.category === i.category)) {
      return i;
    }
    changed = true;
    return { ...i, name: p.name, price: p.price, emoji: p.emoji, category: p.category };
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

// The items as place_order() expects them.
export function orderItems(cart: Cart): { product_id: string; qty: number }[] {
  return cart.items.map((i) => ({ product_id: i.productId, qty: i.qty }));
}

// Checks a value read back from storage. Anything malformed counts as "no cart".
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
    items.push({
      productId: i.productId,
      name: i.name,
      price: i.price,
      emoji: i.emoji,
      category: i.category,
      qty: clampQty(i.qty),
    });
  }
  return items.length ? { vendorId: c.vendorId, vendorName: c.vendorName, items } : null;
}

// --- Is the cart still orderable? (checked against fresh data before checkout) ---

export type CartVendorState = {
  name: string;
  min_order: number;
  // From vendorStatus(): "open" | "full" | "closed_now" | "closed"
  status: string;
};

export type CartProblems = {
  // Messages that stop checkout (store closed, item gone, below minimum...).
  blocking: string[];
  // Per item: why it can't be ordered.
  items: Record<string, string>;
  // How much more food is needed to reach the minimum order (0 when reached).
  shortBy: number;
};

export function cartProblems(
  cart: Cart,
  vendor: CartVendorState | null,
  products: { id: string; vendor_id: string; is_available: boolean }[],
  statusWhy: Record<string, string>,
): CartProblems {
  const blocking: string[] = [];
  const items: Record<string, string> = {};
  if (!vendor) {
    return { blocking: ["This store is no longer on Klows. Clear your cart to order from another store."], items, shortBy: 0 };
  }
  if (vendor.status !== "open") blocking.push(statusWhy[vendor.status] || "This store isn't taking orders right now.");

  let gone = 0;
  let off = 0;
  for (const i of cart.items) {
    const p = products.find((x) => x.id === i.productId && x.vendor_id === cart.vendorId);
    if (!p) {
      items[i.productId] = "No longer on the menu";
      gone++;
    } else if (!p.is_available) {
      items[i.productId] = "Not available now";
      off++;
    }
  }
  if (gone + off > 0) {
    blocking.push(
      gone + off === 1
        ? "One item in your cart can't be ordered right now. Remove it to continue."
        : `${gone + off} items in your cart can't be ordered right now. Remove them to continue.`,
    );
  }

  const shortBy = Math.max(0, (cents(vendor.min_order) - cents(cartSubtotal(cart))) / 100);
  return { blocking, items, shortBy };
}
