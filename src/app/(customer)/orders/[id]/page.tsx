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

  return <OrderTracker initial={order} viewerId={userId} placed={placed === "1"} hasMessages={hasMessages} />;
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
