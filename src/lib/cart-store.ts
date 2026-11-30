import { parseCart, type Cart } from "./cart";

// The cart, saved in this browser (localStorage) per user, so two accounts on one phone
// never share a cart. If storage is blocked, the cart lasts for this page visit only.
// Read it with useSyncExternalStore(subscribe, () => getCart(userId), getServerCart).

const PREFIX = "klows.cart.v1.";

// userId -> cart (null = empty). Missing = not read yet.
const carts = new Map<string, Cart | null>();
const listeners = new Set<() => void>();

function read(userId: string): Cart | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    return raw ? parseCart(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function getCart(userId: string): Cart | null {
  if (!carts.has(userId)) carts.set(userId, read(userId));
  return carts.get(userId) ?? null;
}

// On the server (and during hydration) the cart is not known yet.
export function getServerCart(): Cart | null | undefined {
  return undefined;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // The cart changed in another tab.
  const onStorage = (e: StorageEvent) => {
    if (!e.key?.startsWith(PREFIX)) return;
    carts.set(e.key.slice(PREFIX.length), read(e.key.slice(PREFIX.length)));
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveCart(userId: string, cart: Cart | null) {
  carts.set(userId, cart);
  try {
    if (cart) window.localStorage.setItem(PREFIX + userId, JSON.stringify(cart));
    else window.localStorage.removeItem(PREFIX + userId);
  } catch {
    // Storage blocked (private mode etc.): keep it for this page visit only.
  }
  listeners.forEach((l) => l());
}
