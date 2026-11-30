"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  addItem,
  cartCount,
  cartSubtotal,
  newCartWith,
  refreshItems,
  removeItem,
  setItemQty,
  type Cart,
  type CartVendor,
  type NewCartItem,
} from "@/lib/cart";
import { getCart, getServerCart, saveCart, subscribe } from "@/lib/cart-store";
import { BottomSheet } from "@/components/ui/bottom-sheet";

type CartContextValue = {
  // false until the saved cart has been read in the browser
  ready: boolean;
  cart: Cart | null;
  count: number;
  subtotal: number;
  // Adds food. If the cart holds another vendor's food, asks first ("Start a new cart?").
  add: (vendor: CartVendor, item: NewCartItem, qty: number) => void;
  // `key` = the line (CartItem.key): the same product with other options is another line.
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  // Updates names and prices to the current ones; true when something changed.
  refresh: (current: Parameters<typeof refreshItems>[1], options?: Parameters<typeof refreshItems>[2]) => boolean;
};

const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

type Pending = { vendor: CartVendor; item: NewCartItem; qty: number; oldVendor: string };

export function CartProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, () => getCart(userId), getServerCart);
  const ready = stored !== undefined;
  const cart = stored ?? null;

  const [pending, setPending] = useState<Pending | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const added = useCallback((item: NewCartItem, qty: number) => {
    setToast({ id: Date.now(), text: qty > 1 ? `Added ${qty}× ${item.name}` : `Added ${item.name}` });
  }, []);

  const add = useCallback(
    (vendor: CartVendor, item: NewCartItem, qty: number) => {
      const current = getCart(userId);
      const next = addItem(current, vendor, item, qty);
      if (next === "OTHER_VENDOR") {
        setPending({ vendor, item, qty, oldVendor: current?.vendorName ?? "another store" });
        return;
      }
      saveCart(userId, next);
      added(item, qty);
    },
    [userId, added],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      ready,
      cart,
      count: cartCount(cart),
      subtotal: cartSubtotal(cart),
      add,
      setQty: (key, qty) => {
        const c = getCart(userId);
        if (c) saveCart(userId, setItemQty(c, key, qty));
      },
      remove: (key) => {
        const c = getCart(userId);
        if (c) saveCart(userId, removeItem(c, key));
      },
      clear: () => saveCart(userId, null),
      refresh: (current, options) => {
        const c = getCart(userId);
        if (!c) return false;
        const r = refreshItems(c, current, options);
        if (r.changed) saveCart(userId, r.cart);
        return r.changed;
      },
    }),
    [ready, cart, add, userId],
  );

  return (
    <CartContext.Provider value={value}>
      {children}

      <BottomSheet open={!!pending} onClose={() => setPending(null)} title="Start a new cart?">
        {pending && (
          <>
            <p className="mb-5 text-muted">
              Your cart has food from <b className="text-ink">{pending.oldVendor}</b>. You can order from one
              store at a time. Start a new cart with food from{" "}
              <b className="text-ink">{pending.vendor.name}</b>?
            </p>
            <div className="grid gap-2.5">
              <Button
                block
                onClick={() => {
                  saveCart(userId, newCartWith(pending.vendor, pending.item, pending.qty));
                  added(pending.item, pending.qty);
                  setPending(null);
                }}
              >
                Start new cart
              </Button>
              <Button block variant="neutral" onClick={() => setPending(null)}>
                Keep my cart
              </Button>
            </div>
          </>
        )}
      </BottomSheet>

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
