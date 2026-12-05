"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import {
  addToCarts,
  cartOf,
  cartsCount,
  cartsSubtotal,
  refreshItems,
  removeCart,
  removeItem,
  setItemQty,
  updateCart,
  type Cart,
  type Carts,
  type CartVendor,
  type NewCartItem,
} from "@/lib/cart";
import { getCarts, getServerCarts, saveCarts, subscribe } from "@/lib/cart-store";

type CartContextValue = {
  // false until the saved carts have been read in the browser
  ready: boolean;
  // One cart per store, newest store first. Each store's food is its own order.
  carts: Carts;
  // That store's cart, or null.
  cartFor: (vendorId: string | null | undefined) => Cart | null;
  // All stores together (the cart bar and the Cart tab badge).
  count: number;
  subtotal: number;
  // Adds food to that store's cart (a store not in the cart yet gets its own cart).
  add: (vendor: CartVendor, item: NewCartItem, qty: number) => void;
  // `key` = the line (CartItem.key): the same product with other options is another line.
  setQty: (vendorId: string, key: string, qty: number) => void;
  remove: (vendorId: string, key: string) => void;
  // One store's food, or (no id) everything.
  clear: (vendorId?: string) => void;
  // Updates one store's names and prices to the current ones; true when something changed.
  refresh: (
    vendorId: string,
    current: Parameters<typeof refreshItems>[1],
    options?: Parameters<typeof refreshItems>[2],
  ) => boolean;
};

const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

export function CartProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, () => getCarts(userId), getServerCarts);
  const ready = stored !== undefined;
  const carts = useMemo(() => stored ?? [], [stored]);

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const add = useCallback(
    (vendor: CartVendor, item: NewCartItem, qty: number) => {
      saveCarts(userId, addToCarts(getCarts(userId), vendor, item, qty));
      setToast({ id: Date.now(), text: qty > 1 ? `Added ${qty}× ${item.name}` : `Added ${item.name}` });
    },
    [userId],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      ready,
      carts,
      cartFor: (vendorId) => cartOf(carts, vendorId),
      count: cartsCount(carts),
      subtotal: cartsSubtotal(carts),
      add,
      setQty: (vendorId, key, qty) =>
        saveCarts(userId, updateCart(getCarts(userId), vendorId, (c) => setItemQty(c, key, qty))),
      remove: (vendorId, key) => saveCarts(userId, updateCart(getCarts(userId), vendorId, (c) => removeItem(c, key))),
      clear: (vendorId) => saveCarts(userId, vendorId ? removeCart(getCarts(userId), vendorId) : []),
      refresh: (vendorId, current, options) => {
        let changed = false;
        const next = updateCart(getCarts(userId), vendorId, (c) => {
          const r = refreshItems(c, current, options);
          changed = r.changed;
          return r.cart;
        });
        if (changed) saveCarts(userId, next);
        return changed;
      },
    }),
    [ready, carts, add, userId],
  );

  return (
    <CartContext.Provider value={value}>
      {children}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[62px] z-[1500] flex justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            className="animate-rise pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-[14px] font-semibold text-white shadow-raised"
          >
            <Icon name="check" className="h-[18px] w-[18px]" />
            <span className="min-w-0 truncate">{toast.text}</span>
            <Link
              href="/cart"
              onClick={() => setToast(null)}
              className="flex min-h-9 flex-none items-center rounded-full bg-white/15 px-3 text-[13px]"
            >
              View cart
            </Link>
          </div>
        )}
      </div>
    </CartContext.Provider>
  );
}
