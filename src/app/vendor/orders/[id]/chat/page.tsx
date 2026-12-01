import type { Metadata } from "next";
import Link from "next/link";
import { ChatView } from "@/components/chat/chat-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { loadChat, type ChatMessage } from "@/lib/chat";
import { parseOrderId } from "@/lib/orders";
import { loadVendorOrder, type MyStore, type VendorOrderDetail } from "@/lib/vendor-orders";
import { getMyStore } from "../../../my-store";

export const metadata: Metadata = { title: "Chat · Klows" };

// Order chat with the customer (Step 14), with quick replies.
export default async function VendorChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, userId } = await requireRole("vendor");
  const orderId = parseOrderId((await params).id);
  if (!orderId) return <NotFound />;

  let order: VendorOrderDetail | null;
  let store: MyStore | null;
  let messages: ChatMessage[];
  try {
    [order, store, messages] = await Promise.all([
      loadVendorOrder(supabase, orderId),
      getMyStore(supabase),
      loadChat(supabase, orderId),
    ]);
  } catch (err) {
    console.error("Loading the chat failed:", err);
    return (
      <main>
        <TopBar title="Chat" fallback={`/vendor/orders/${orderId}`} />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this chat"
          actions={
            <Link href={`/vendor/orders/${orderId}/chat`} className={buttonClass()}>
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
  if (!order || !store) return <NotFound />;

  return (
    <ChatView
      role="vendor"
      orderId={order.id}
      otherName={order.customer_name}
      initialOrder={{ status: order.status, ended_at: order.ended_at }}
      fulfillment={order.fulfillment}
      timeZone={store.timezone}
      viewerId={userId}
      initialMessages={messages}
      backHref={`/vendor/orders/${order.id}`}
    />
  );
}

function NotFound() {
  return (
    <main>
      <TopBar title="Chat" fallback="/vendor/orders" />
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
