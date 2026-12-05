import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { chatHasMessages } from "@/lib/chat";
import { parseOrderId } from "@/lib/orders";
import { loadVendorOrder, type VendorOrderDetail } from "@/lib/vendor-orders";
import { loadOrderBlock } from "@/lib/blocks-server";
import { VendorOrderView } from "./order-view";

export const metadata: Metadata = { title: "Order · Klows" };

// One order for the vendor: status buttons, customer details, items and history.
export default async function VendorOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRole("vendor");
  const orderId = parseOrderId((await params).id);
  if (!orderId) return <NotFound />;

  let order: VendorOrderDetail | null;
  let hasMessages: boolean;
  let blockId: number | null;
  try {
    [order, hasMessages, blockId] = await Promise.all([
      loadVendorOrder(supabase, orderId),
      // Only decides whether a closed chat still shows "View chat": never fail the page.
      chatHasMessages(supabase, orderId).catch(() => true),
      // Step 20: "Block this customer" or "You blocked this customer". Never fails the page
      // (block_customer() answers ALREADY_BLOCKED, which the button shows as blocked).
      loadOrderBlock(supabase, orderId).catch(() => null),
    ]);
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
  return <VendorOrderView initial={order} hasMessages={hasMessages} blocked={blockId !== null} />;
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
