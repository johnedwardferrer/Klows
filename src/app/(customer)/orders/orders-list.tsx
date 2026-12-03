"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useChatUnread } from "@/components/chat/unread-provider";
import { UnreadPill } from "@/components/chat/unread-pill";
import { OrderStatusPill } from "@/components/ui/order-parts";
import { Icon } from "@/components/icons";
import { Notice } from "@/components/ui/notice";
import { StarIcon, Stars } from "@/components/ui/stars";
import { useLiveOrders } from "@/components/use-live-orders";
import { formatDateTime, formatPrice } from "@/lib/format";
import { requestedText } from "@/lib/serve-time";
import { isActive, itemSummary, loadMyOrders, type CustomerOrder } from "@/lib/orders";
import { createClient } from "@/lib/supabase/client";

// Order history: active orders first, then past ones. Kept up to date live.
export function OrdersList({ initial }: { initial: CustomerOrder[] }) {
  const [orders, setOrders] = useState(initial);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const seq = useRef(0);

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const fresh = await loadMyOrders(createClient());
      if (mine !== seq.current) return;
      setOrders(fresh);
      setRefreshFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing orders failed:", err);
      setRefreshFailed(true);
    }
  }, []);
  useLiveOrders(refetch);

  const active = orders.filter((o) => isActive(o.status));
  const past = orders.filter((o) => !isActive(o.status));

  return (
    <div className="px-4 pt-4">
      {refreshFailed && <Notice tone="error">We couldn&apos;t refresh your orders. Trying again…</Notice>}
      {active.length > 0 && <Group title="Active" orders={active} />}
      {past.length > 0 && <Group title="Past orders" orders={past} />}
    </div>
  );
}

function Group({ title, orders }: { title: string; orders: CustomerOrder[] }) {
  const { unread } = useChatUnread();
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-[17px] font-bold tracking-tight">{title}</h2>
      <ul className="grid grid-cols-1 gap-3">
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={o.status === "completed" && !o.review ? `/orders/${o.id}#rate` : `/orders/${o.id}`} className="block rounded-card bg-surface p-4 shadow-card active:scale-[.99]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{o.vendor_name}</div>
                  <div className="text-[13px] text-muted">
                    #{o.id} · {formatDateTime(o.created_at, o.timezone)} · {requestedText(o.requested_at, o.timezone)}
                  </div>
                </div>
                <div className="flex flex-none flex-col items-end gap-1.5">
                  <OrderStatusPill status={o.status} />
                  <UnreadPill count={unread.get(o.id) ?? 0} />
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-[14px] text-muted">{itemSummary(o.items)}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-bold">{formatPrice(o.total)}</span>
                <span className="flex items-center gap-1 text-sm font-semibold text-primary">
                  {isActive(o.status) ? "Track order" : "View order"}
                  <Icon name="chev" className="h-4 w-4" />
                </span>
              </div>
              {o.status === "completed" && <RateStrip order={o} />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Step 11: on a completed order, "How was it?" with empty stars (opens the rating card), or
// the stars the customer gave.
function RateStrip({ order }: { order: CustomerOrder }) {
  if (order.review) {
    return (
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[13.5px] text-muted" data-testid="rated">
        You rated
        <Stars value={order.review.rating} className="h-[15px] w-[15px]" />
        {order.review.vendor_reply && <span className="font-semibold text-ink">· Store replied</span>}
      </div>
    );
  }
  return (
    <div className="mt-3 flex items-center justify-between gap-3 rounded-btn bg-primary-soft px-3 py-2.5" data-testid="rate-strip">
      <span className="text-[14px] font-semibold text-primary-dark">How was it? Rate your order</span>
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <StarIcon key={n} filled={false} className="h-[18px] w-[18px]" />
        ))}
      </span>
    </div>
  );
}
