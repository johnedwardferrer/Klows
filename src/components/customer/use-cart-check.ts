"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { cartProblems, type Cart, type CartProblems } from "@/lib/cart";
import { minOrderMessage } from "@/lib/orders";
import { OPTION_GROUP_COLUMNS, toGroups, type OptionGroup } from "@/lib/product-options";
import { createClient } from "@/lib/supabase/client";
import {
  PRODUCT_COLUMNS,
  STATUS_WHY,
  customerProduct,
  numericVendor,
  vendorStatus,
  type Hours,
  type Product,
  type ProductRow,
  type StoreVendor,
} from "@/lib/vendors";
import { useCart } from "./cart-provider";

export type CartCheck =
  | { state: "loading" }
  | { state: "error"; retry: () => void }
  | {
      state: "ready";
      vendor: StoreVendor | null;
      // The store's weekly hours (checkout checks the chosen time against them).
      hours: Hours[];
      problems: CartProblems & { messages: string[] };
      pricesChanged: boolean;
      // Product photos by product id (the cart itself keeps only the emoji).
      photos: Map<string, string>;
      retry: () => void;
      // Checks again in the background, keeping the current result on screen.
      recheck: () => void;
    };

// Loads one store's cart: its store and products fresh from the database and says whether the cart
// can be ordered: store open, every item still on the menu and available, its chosen
// options still valid (Step 10b), minimum order reached. Also updates names and prices in the cart. place_order() checks all of this
// again; this is so the customer sees problems before pressing "Place order".
export function useCartCheck(cart: Cart | null): CartCheck {
  const { refresh } = useCart();
  const [data, setData] = useState<
    | {
        key: string;
        vendor: StoreVendor | null;
        products: Product[];
        groups: Map<string, OptionGroup[]>;
        hours: Hours[];
        pricesChanged: boolean;
      }
    | "error"
    | null
  >(null);
  const [attempt, setAttempt] = useState(0);

  // Reload only when the store or the list of products changes, not on quantity changes.
  const vendorId = cart?.vendorId ?? null;
  const ids = useMemo(() => (cart ? cart.items.map((i) => i.productId).sort().join(",") : ""), [cart]);
  const key = `${vendorId}|${ids}|${attempt}`;

  useEffect(() => {
    if (!vendorId || !ids) return;
    let stale = false;
    const supabase = createClient();
    Promise.all([
      supabase.rpc("get_vendor", { p_vendor_id: vendorId }),
      supabase.from("products").select(PRODUCT_COLUMNS).in("id", ids.split(",")),
      supabase.from("operating_hours").select("day_of_week, opens, closes").eq("vendor_id", vendorId),
      supabase.from("option_groups").select(OPTION_GROUP_COLUMNS).in("product_id", ids.split(",")),
    ])
      .then(([v, p, h, g]) => {
        if (stale) return;
        if (v.error || p.error || h.error || g.error) {
          console.error(
            "Checking the cart failed:",
            v.error?.message ?? p.error?.message ?? h.error?.message ?? g.error?.message,
          );
          setData("error");
          return;
        }
        const row = (v.data as StoreVendor[] | null)?.[0];
        const products = ((p.data ?? []) as ProductRow[]).map(customerProduct);
        const groups = new Map<string, OptionGroup[]>();
        for (const group of toGroups((g.data ?? []) as Parameters<typeof toGroups>[0])) {
          groups.set(group.product_id, [...(groups.get(group.product_id) ?? []), group]);
        }
        // Current option names and extra prices, to refresh the cart's copy.
        const options = [...groups.values()].flat().flatMap((group) =>
          group.options.map((o) => ({ id: o.id, group: group.name, name: o.name, extra: o.extra_price })),
        );
        const pricesChanged = refresh(vendorId, products.filter((x) => x.vendor_id === vendorId), options);
        setData({
          key,
          vendor: row ? numericVendor(row) : null,
          products,
          groups,
          hours: (h.data ?? []) as Hours[],
          pricesChanged,
        });
      })
      .catch((err) => {
        if (stale) return;
        console.error("Checking the cart failed:", err);
        setData("error");
      });
    return () => {
      stale = true;
    };
    // `refresh` only writes the cart; `key` changes with vendorId/ids/attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Check again when the phone wakes up (the store may have closed meanwhile).
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && setAttempt((a) => a + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const recheck = useCallback(() => setAttempt((a) => a + 1), []);
  const retry = useCallback(() => {
    setData(null);
    setAttempt((a) => a + 1);
  }, []);

  return useMemo<CartCheck>(() => {
    if (data === "error") return { state: "error", retry };
    // While re-checking the same items, keep showing the last result (no flashing).
    if (!cart || !data || !data.key.startsWith(`${vendorId}|${ids}|`)) return { state: "loading" };
    const v = data.vendor;
    const base = cartProblems(
      cart,
      v ? { name: v.name, min_order: v.min_order, status: vendorStatus(v) } : null,
      data.products,
      STATUS_WHY,
      data.groups,
    );
    const messages = [...base.blocking];
    if (v && base.shortBy > 0) messages.push(minOrderMessage(v.name, v.min_order, base.shortBy));
    return {
      state: "ready",
      vendor: v,
      hours: data.hours,
      problems: { ...base, messages },
      pricesChanged: data.pricesChanged,
      photos: new Map(data.products.flatMap((p) => (p.photo_url ? [[p.id, p.photo_url] as const] : []))),
      retry,
      recheck,
    };
  }, [data, cart, vendorId, ids, retry, recheck]);
}
