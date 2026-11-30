import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { TopBar } from "@/components/customer/top-bar";
import { buttonClass } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/require-role";
import { loadMyOrders, type CustomerOrder } from "@/lib/orders";
import { OrdersList } from "./orders-list";

export const metadata: Metadata = { title: "Orders · Klows" };

// Order history, newest first.
export default async function OrdersPage() {
  const { supabase } = await requireRole("customer");

  let orders: CustomerOrder[];
  try {
    orders = await loadMyOrders(supabase);
  } catch (err) {
    console.error("Loading orders failed:", err);
    return (
      <main>
        <TopBar title="Orders" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your orders"
          actions={
            <Link href="/orders" className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }

  return (
    <main>
      <TopBar title="Orders" />
      {orders.length ? (
        <OrdersList initial={orders} />
      ) : (
        <EmptyState
          emoji="🧾"
          tone="sky"
          title="No orders yet"
          actions={
            <Link href="/browse" className={buttonClass()}>
              Find something to eat
            </Link>
          }
        >
          Your orders and their status will show here.
        </EmptyState>
      )}
    </main>
  );
}
