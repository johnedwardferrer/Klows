"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ItemLines, OrderStatusPill, Timeline, Totals, WantedPill } from "@/components/ui/order-parts";
import { TopBar } from "@/components/ui/top-bar";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useLiveOrders } from "@/components/use-live-orders";
import { formatDateTime } from "@/lib/format";
import { clock, requestedText } from "@/lib/serve-time";
import { isActive, loadMyOrder, orderHeadline, paymentText, timeline, type TrackedOrder } from "@/lib/orders";
import { createClient } from "@/lib/supabase/client";
import { cancelOrder } from "../actions";
import { RateCard } from "./rate-card";
import { ChatButton } from "@/components/chat/chat-button";
import { ReportButton } from "@/components/reports/report-button";
import { submitReport } from "../../actions";

const card = "rounded-card bg-surface p-4 shadow-card";

// Order tracking: status, timeline and details, kept up to date live.
export function OrderTracker({
  initial,
  viewerId,
  placed,
  hasMessages,
  opensAt = null,
}: {
  initial: TrackedOrder;
  viewerId: string;
  placed: boolean;
  hasMessages: boolean;
  // Step 21: the store's opening time today, for a pre-order placed while it was closed.
  opensAt?: string | null;
}) {
  const [order, setOrder] = useState(initial);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const seq = useRef(0);

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const fresh = await loadMyOrder(createClient(), initial.id);
      if (mine !== seq.current) return; // a newer refresh started
      if (fresh) setOrder(fresh);
      setRefreshFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing the order failed:", err);
      setRefreshFailed(true);
    }
  }, [initial.id]);

  const live = useLiveOrders(refetch, initial.id);

  const head = orderHeadline(order, viewerId);
  const steps = timeline(order, viewerId);
  const delivery = order.fulfillment === "delivery";
  const accepted = order.history.some((h) => h.status === "accepted");

  async function doCancel() {
    setCancelling(true);
    setCancelError("");
    let res: Awaited<ReturnType<typeof cancelOrder>>;
    try {
      res = await cancelOrder(order.id);
    } catch {
      res = { ok: false, message: "We couldn't cancel the order. Check your connection and try again." };
    }
    setCancelling(false);
    setConfirmCancel(false);
    if (!res.ok) setCancelError(res.message);
    await refetch();
  }

  return (
    <main>
      <TopBar title={`Order #${order.id}`} fallback="/orders" />

      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        {placed && (
          <section className="rounded-card bg-surface px-4 py-6 text-center shadow-card">
            <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-open-soft text-open-ink">
              <Icon name="check" className="h-7 w-7" />
            </span>
            <h2 className="text-xl font-bold tracking-tight">Order sent to {order.vendor_name}</h2>
            <p className="mt-1 text-muted">Your order number is</p>
            <p className="mt-1 text-4xl font-bold tracking-tight text-primary" data-testid="order-number">
              #{order.id}
            </p>
            {order.preorder && order.requested_at && (
              <p className="mt-3 text-[14px] text-muted" data-testid="preorder-confirm">
                Pre-order for {clock(new Date(order.requested_at), order.timezone)}.
                {opensAt && order.status === "pending" && (
                  <> The store will confirm when they open at {clock(new Date(opensAt), order.timezone)}.</>
                )}
              </p>
            )}
          </section>
        )}

        {refreshFailed && <Notice tone="error">We couldn&apos;t refresh this order. Trying again…</Notice>}
        {cancelError && <Notice tone="error">{cancelError}</Notice>}

        <section className={card} aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[19px] leading-snug font-bold" data-testid="order-headline">
              {head.title}
            </h2>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-[14px] text-muted">{head.text}</p>
          <div className="mt-2.5 mb-4 flex flex-wrap items-center gap-2 text-[14px] text-muted">
            <span>You want it</span>
            <WantedPill requestedAt={order.requested_at} timeZone={order.timezone} preorder={order.preorder} />
          </div>
          <Timeline steps={steps} timeZone={order.timezone} />
          {order.status === "pending" && (
            <Button block variant="secondary" className="mt-5" onClick={() => setConfirmCancel(true)}>
              Cancel order
            </Button>
          )}
        </section>

        <RateCard order={order} onSent={refetch} />

        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="min-w-0 truncate text-[17px] font-bold">{order.vendor_name}</h2>
            <Link href={`/store/${order.vendor_id}`} className="-my-3 flex-none py-3 text-sm font-semibold text-primary">
              View store
            </Link>
          </div>
          <dl className="grid gap-2.5 text-[15px]">
            {delivery ? (
              <Detail label="Deliver to">{order.delivery_address}</Detail>
            ) : (
              <Detail label="Pick up at">
                {order.pickup_address ??
                  (accepted ? "Ask the vendor" : (
                    <span className="font-normal text-muted">Shown after the vendor accepts</span>
                  ))}
              </Detail>
            )}
            <Detail label="Payment">{paymentText(order.fulfillment)}</Detail>
            {order.vendor_phone && (
              <Detail label="Vendor's number">
                <a href={`tel:${order.vendor_phone}`} className="-my-3 inline-block py-3 text-primary">
                  {order.vendor_phone}
                </a>
              </Detail>
            )}
            {order.note && <Detail label="Your note">{order.note}</Detail>}
            <Detail label="Wanted">{requestedText(order.requested_at, order.timezone)}</Detail>
            <Detail label="Placed">{formatDateTime(order.created_at, order.timezone)}</Detail>
          </dl>
          <div className="mt-4 empty:hidden">
            <ChatButton
              orderId={order.id}
              href={`/orders/${order.id}/chat`}
              label={`Chat with ${order.vendor_name}`}
              order={order}
              hasMessages={hasMessages}
            />
          </div>
        </section>

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">What you ordered</h2>
          <ItemLines items={order.items} />
          <div className="mt-3 border-t border-line pt-3">
            <Totals subtotal={order.subtotal} deliveryFee={order.delivery_fee} total={order.total} delivery={delivery} />
          </div>
        </section>

        <div className="flex flex-col items-center pb-2">
          {/* Step 17: no-show, unsafe food, a fake store... -> the Klows team checks it. */}
          <ReportButton targetType="order" targetId={order.id} action={submitReport} label="Report a problem" />
          {isActive(order.status) && (
            <p className="text-center text-[12.5px] text-muted">
              {live ? "Live updates are on." : "Updates every 10 seconds."}
            </p>
          )}
        </div>
      </div>

      <BottomSheet open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this order?">
        <p className="mb-5 text-muted">
          {order.vendor_name} hasn&apos;t accepted it yet. You can cancel now; you won&apos;t be charged.
        </p>
        <div className="grid gap-2.5">
          <Button block onClick={doCancel} disabled={cancelling}>
            {cancelling ? "Cancelling…" : "Yes, cancel order"}
          </Button>
          <Button block variant="neutral" onClick={() => setConfirmCancel(false)}>
            Keep order
          </Button>
        </div>
      </BottomSheet>
    </main>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2.5">
      <dt className="text-[13.5px] font-medium text-muted">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
