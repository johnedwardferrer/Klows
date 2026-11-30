import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { parseOrderId } from "@/lib/orders";
import { loadVendorOrder, type VendorOrderDetail } from "@/lib/vendor-orders";
import { VendorOrderView } from "./order-view";

export const metadata: Metadata = { title: "Order · Klows" };

// One order for the vendor: status buttons, customer details, items and history.
export default async function VendorOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRole("vendor");
  const orderId = parseOrderId((await params).id);
  if (!orderId) return <NotFound />;

  let order: VendorOrderDetail | null;
  try {
    order = await loadVendorOrder(supabase, orderId);
  } catch (err) {
    console.error("Loading the vendor order failed:", err);
    return (
      <main>
        <TopBar title="Order" fallback="/vendor/orders" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this order"
          actions={
            <Link href={`/vendor/orders/${orderId}`} className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }
  // vendor_orders() returns only this vendor's orders: someone else's looks like a missing one.
  if (!order) return <NotFound />;
  return <VendorOrderView initial={order} />;
}

function NotFound() {
  return (
    <main>
      <TopBar title="Order" fallback="/vendor/orders" />
      <EmptyState
        emoji="🧾"
        tone="sky"
        title="We couldn't find that order"
        actions={
          <Link href="/vendor/orders" className={buttonClass()}>
            See your orders
          </Link>
        }
      >
        The link may be wrong, or the order belongs to another store.
      </EmptyState>
    </main>
  );
}
