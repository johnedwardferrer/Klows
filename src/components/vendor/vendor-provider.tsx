"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { useLiveOrders } from "@/components/use-live-orders";
import { createClient } from "@/lib/supabase/client";
import { loadMyStore, loadVendorOrders, type MyStore, type VendorOrder } from "@/lib/vendor-orders";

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
// The "New order #…" toast, sound and bell come from NotificationProvider (Step 15).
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
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const supabase = createClient();
      const [freshOrders, freshStore] = await Promise.all([loadVendorOrders(supabase), loadMyStore(supabase)]);
      if (mine !== seq.current) return; // a newer refresh started
      setOrders(freshOrders);
      if (freshStore) setStore(freshStore);
      setRefreshFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing orders failed:", err);
      setRefreshFailed(true);
    }
  }, []);

  const live = useLiveOrders(refresh);

  const patchStore = useCallback((patch: Partial<MyStore>) => setStore((s) => ({ ...s, ...patch })), []);
  const newCount = orders.filter((o) => o.status === "pending").length;

  return (
    <Ctx.Provider value={{ userId, store, orders, newCount, live, refreshFailed, refresh, patchStore }}>
      {children}
    </Ctx.Provider>
  );
}
