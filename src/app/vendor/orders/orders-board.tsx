"use client";

import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { LiveNote, OrderCards, VendorHeader } from "@/components/vendor/vendor-parts";
import { useVendor } from "@/components/vendor/vendor-provider";
import { GROUPS, GROUP_TEXT, ordersIn, type OrderGroup } from "@/lib/vendor-orders";

const EMPTY: Record<OrderGroup, string> = {
  new: "No new orders right now. New orders from customers show up here.",
  active: "No orders in progress. Orders you accept show up here.",
  done: "No completed orders yet.",
  closed: "No declined or cancelled orders.",
};

export function OrdersBoard({ group }: { group: OrderGroup }) {
  const { orders } = useVendor();
  const list = ordersIn(orders, group);

  return (
    <main>
      <VendorHeader title="Orders" />
      <nav aria-label="Filter orders" className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-4">
        {GROUPS.map((g) => {
          const on = g === group;
          return (
            <Link
              key={g}
              href={`/vendor/orders?f=${g}`}
              replace
              aria-current={on ? "page" : undefined}
              className={`flex min-h-11 flex-none items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold ${
                on ? "bg-primary text-white" : "bg-surface text-ink shadow-card"
              }`}
            >
              {GROUP_TEXT[g]}
              <span className={`rounded-full px-1.5 text-[12px] ${on ? "bg-white/20" : "bg-line"}`}>
                {ordersIn(orders, g).length}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="px-4 pt-4">
        {orders.length === 0 ? (
          <EmptyState emoji="🧾" tone="sky" title="No orders yet">
            When customers order from your store, their orders show up here.
          </EmptyState>
        ) : (
          <OrderCards orders={list} empty={EMPTY[group]} />
        )}
      </div>
      <LiveNote />
    </main>
  );
}
