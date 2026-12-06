import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { buttonClass } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/require-role";
import { chatHasMessages } from "@/lib/chat";
import { loadMyOrder, parseOrderId, type TrackedOrder } from "@/lib/orders";
import { OrderTracker } from "./order-tracker";

export const metadata: Metadata = { title: "Order · Klows" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string }>;
};

// One order: confirmation (right after checkout), status, timeline and details.
export default async function OrderPage({ params, searchParams }: Props) {
  const { supabase, userId } = await requireRole("customer");
  const [{ id }, { placed }] = await Promise.all([params, searchParams]);
  const orderId = parseOrderId(id);
  if (!orderId) return <OrderNotFound />;

  let order: TrackedOrder | null;
  let hasMessages: boolean;
  try {
    [order, hasMessages] = await Promise.all([
      loadMyOrder(supabase, orderId),
      // Only decides whether a closed chat still shows "View chat": never fail the page.
      chatHasMessages(supabase, orderId).catch(() => true),
    ]);
  } catch (err) {
    console.error("Loading order failed:", err);
    return (
      <main>
        <TopBar title="Order" fallback="/orders" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this order"
          actions={
            <Link href={`/orders/${orderId}`} className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }
  // RLS: someone else's order looks exactly like a missing one.
  if (!order) return <OrderNotFound />;

  // Step 21: right after a pre-order placed while the store was closed, say when it opens
  // ("The store will confirm when they open at 10:00 AM."). opens_at is null once it opens.
  let opensAt: string | null = null;
  if (placed === "1" && order.preorder && order.status === "pending") {
    const { data, error } = await supabase.rpc("get_vendor", { p_vendor_id: order.vendor_id });
    if (error) console.error("Loading the store's opening time failed:", error.message);
    opensAt = ((data ?? []) as { opens_at: string | null }[])[0]?.opens_at ?? null;
  }

  return (
    <OrderTracker
      initial={order}
      viewerId={userId}
      placed={placed === "1"}
      hasMessages={hasMessages}
      opensAt={opensAt}
    />
  );
}

function OrderNotFound() {
  return (
    <main>
      <TopBar title="Order" fallback="/orders" />
      <EmptyState
        emoji="🧾"
        tone="sky"
        title="We couldn't find that order"
        actions={
          <Link href="/orders" className={buttonClass()}>
            See your orders
          </Link>
        }
      >
        The link may be wrong, or the order belongs to another account.
      </EmptyState>
    </main>
  );
}
