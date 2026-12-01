import type { Metadata } from "next";
import Link from "next/link";
import { ChatView } from "@/components/chat/chat-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { loadChat, type ChatMessage } from "@/lib/chat";
import { loadMyOrder, parseOrderId, type TrackedOrder } from "@/lib/orders";

export const metadata: Metadata = { title: "Chat · Klows" };

// Order chat with the store (Step 14).
export default async function CustomerChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, userId } = await requireRole("customer");
  const orderId = parseOrderId((await params).id);
  if (!orderId) return <NotFound />;

  let order: TrackedOrder | null;
  let messages: ChatMessage[];
  try {
    [order, messages] = await Promise.all([loadMyOrder(supabase, orderId), loadChat(supabase, orderId)]);
  } catch (err) {
    console.error("Loading the chat failed:", err);
    return (
      <main>
        <TopBar title="Chat" fallback={`/orders/${orderId}`} />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this chat"
          actions={
            <Link href={`/orders/${orderId}/chat`} className={buttonClass()}>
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
  if (!order) return <NotFound />;

  return (
    <ChatView
      role="customer"
      orderId={order.id}
      otherName={order.vendor_name}
      initialOrder={{ status: order.status, ended_at: order.ended_at }}
      fulfillment={order.fulfillment}
      timeZone={order.timezone}
      viewerId={userId}
      initialMessages={messages}
      backHref={`/orders/${order.id}`}
    />
  );
}

function NotFound() {
  return (
    <main>
      <TopBar title="Chat" fallback="/orders" />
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
