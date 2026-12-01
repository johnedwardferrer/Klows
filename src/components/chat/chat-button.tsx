"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useChatUnread } from "@/components/chat/unread-provider";
import { UnreadPill } from "@/components/chat/unread-pill";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { isChatOpen, showChatButton } from "@/lib/chat";
import type { OrderStatus } from "@/lib/orders";

// "Chat with …" on an order page (Step 14), with the number of unread messages. "View chat"
// once sending has closed; hidden when it's closed and there was never a message.
export function ChatButton({
  orderId,
  href,
  label,
  order,
  hasMessages,
}: {
  orderId: number;
  href: string;
  label: string;
  order: { status: OrderStatus; ended_at: string | null };
  hasMessages: boolean;
}) {
  const unread = useChatUnread().unread.get(orderId) ?? 0;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  if (!showChatButton(order, hasMessages || unread > 0, now)) return null;
  const open = isChatOpen(order, now);
  return (
    <Link href={href} data-testid="chat-button" className={buttonClass("secondary", "flex w-full")}>
      <Icon name="chat" />
      <span className="min-w-0 truncate">{open ? label : "View chat"}</span>
      <UnreadPill count={unread} />
    </Link>
  );
}
