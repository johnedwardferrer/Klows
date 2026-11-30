"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useLiveOrders } from "@/components/use-live-orders";
import { createClient } from "@/lib/supabase/client";
import { loadMyStore, loadVendorOrders, newPendingIds, type MyStore, type VendorOrder } from "@/lib/vendor-orders";

type VendorContext = {
  userId: string;
  store: MyStore;
  orders: VendorOrder[];
  // Number of new (pending) orders, for the Orders tab badge.
  newCount: number;
  live: boolean;
  refreshFailed: boolean;
  refresh: () => Promise<void>;
  // Show a change right away (e.g. the open switch) until the next refresh confirms it.
  patchStore: (patch: Partial<MyStore>) => void;
};

const Ctx = createContext<VendorContext | null>(null);

export function useVendor(): VendorContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useVendor must be used inside VendorProvider");
  return ctx;
}

// Shared by every vendor screen: the store and all its orders, kept up to date with
// useLiveOrders (Realtime + 10-second refresh + refresh when the page is visible again).
// Shows a "New order" toast when a new order arrives.
export function VendorProvider({
  userId,
  initialStore,
  initialOrders,
  children,
}: {
  userId: string;
  initialStore: MyStore;
  initialOrders: VendorOrder[];
  children: React.ReactNode;
}) {
  const [store, setStore] = useState(initialStore);
  const [orders, setOrders] = useState(initialOrders);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [toast, setToast] = useState<{ key: number; ids: number[] } | null>(null);
  const known = useRef(new Set(initialOrders.map((o) => o.id)));
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const supabase = createClient();
      const [freshOrders, freshStore] = await Promise.all([loadVendorOrders(supabase), loadMyStore(supabase)]);
      if (mine !== seq.current) return; // a newer refresh started
      const arrived = newPendingIds(freshOrders, known.current);
      freshOrders.forEach((o) => known.current.add(o.id));
      setOrders(freshOrders);
      if (freshStore) setStore(freshStore);
      setRefreshFailed(false);
      if (arrived.length) setToast({ key: Date.now(), ids: arrived });
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing orders failed:", err);
      setRefreshFailed(true);
    }
  }, []);

  const live = useLiveOrders(refresh);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const patchStore = useCallback((patch: Partial<MyStore>) => setStore((s) => ({ ...s, ...patch })), []);
  const newCount = orders.filter((o) => o.status === "pending").length;

  return (
    <Ctx.Provider value={{ userId, store, orders, newCount, live, refreshFailed, refresh, patchStore }}>
      {children}
      <div aria-live="assertive" className="pointer-events-none fixed inset-x-0 top-3 z-[1500] flex justify-center px-4">
        {toast && (
          <div
            key={toast.key}
            data-testid="new-order-toast"
            className="animate-rise pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-[14px] font-semibold text-white shadow-raised"
          >
            <Icon name="bell" className="h-[18px] w-[18px]" />
            <span className="min-w-0 truncate">
              {toast.ids.length === 1 ? `New order #${toast.ids[0]}` : `${toast.ids.length} new orders`}
            </span>
            <Link
              href={toast.ids.length === 1 ? `/vendor/orders/${toast.ids[0]}` : "/vendor/orders?f=new"}
              onClick={() => setToast(null)}
              className="flex min-h-11 flex-none items-center rounded-full bg-white/15 px-4 text-[13px]"
            >
              View
            </Link>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
