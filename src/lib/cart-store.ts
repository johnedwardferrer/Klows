import { parseCarts, type Carts } from "./cart";

// The carts (one per store), saved in this browser (localStorage) per user, so two accounts
// on one phone never share a cart. If storage is blocked, the carts last for this page visit
// only. Read them with useSyncExternalStore(subscribe, () => getCarts(userId), getServerCarts).
// The key is the same as when a cart held one store: a cart saved then still loads
// (parseCarts reads both), and "Delete my account" clears it the same way.

const PREFIX = "klows.cart.v1.";

// One empty list, so useSyncExternalStore sees the same value while nothing changes.
const EMPTY: Carts = [];

// userId -> carts. Missing = not read yet.
const carts = new Map<string, Carts>();
const listeners = new Set<() => void>();

function read(userId: string): Carts {
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    const list = raw ? parseCarts(JSON.parse(raw)) : EMPTY;
    return list.length ? list : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function getCarts(userId: string): Carts {
  if (!carts.has(userId)) carts.set(userId, read(userId));
  return carts.get(userId) ?? EMPTY;
}

// On the server (and during hydration) the carts are not known yet.
export function getServerCarts(): Carts | undefined {
  return undefined;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // The carts changed in another tab.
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

export function saveCarts(userId: string, list: Carts) {
  const next = list.length ? list : EMPTY;
  carts.set(userId, next);
  try {
    if (next.length) window.localStorage.setItem(PREFIX + userId, JSON.stringify(next));
    else window.localStorage.removeItem(PREFIX + userId);
  } catch {
    // Storage blocked (private mode etc.): keep it for this page visit only.
  }
  listeners.forEach((l) => l());
}
