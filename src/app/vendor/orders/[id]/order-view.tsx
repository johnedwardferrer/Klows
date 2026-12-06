"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ItemLines, Totals, WantedPill } from "@/components/ui/order-parts";
import { TopBar } from "@/components/ui/top-bar";
import { useLiveOrders } from "@/components/use-live-orders";
import { ReasonSheet, VendorStatusPill, useOrderAction } from "@/components/vendor/vendor-parts";
import { useVendor } from "@/components/vendor/vendor-provider";
import { formatClock, formatDateTime } from "@/lib/format";
import { isActive, paymentText } from "@/lib/orders";
import { requestedText } from "@/lib/serve-time";
import { spotDistanceText, spotMapLink } from "@/lib/delivery";
import { createClient } from "@/lib/supabase/client";
import {
  VENDOR_STATUS_TITLE,
  canCancel,
  canDecline,
  historyLabel,
  loadVendorOrder,
  nextAction,
  type VendorOrderDetail,
} from "@/lib/vendor-orders";

import { VendorReview } from "@/components/vendor/review-reply";
import { ChatButton } from "@/components/chat/chat-button";
import { ReportButton } from "@/components/reports/report-button";
import { submitReport } from "@/app/vendor/actions";
import { BlockCustomerButton } from "@/components/vendor/block-customer";

const card = "rounded-card bg-surface p-4 shadow-card";

export function VendorOrderView({
  initial,
  hasMessages,
  blocked,
}: {
  initial: VendorOrderDetail;
  hasMessages: boolean;
  blocked: boolean;
}) {
  const { store, userId } = useVendor();
  const [order, setOrder] = useState(initial);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [sheet, setSheet] = useState<"decline" | "cancel" | null>(null);
  const seq = useRef(0);

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const fresh = await loadVendorOrder(createClient(), initial.id);
      if (mine !== seq.current) return;
      if (fresh) setOrder(fresh);
      setRefreshFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing the order failed:", err);
      setRefreshFailed(true);
    }
  }, [initial.id]);

  const live = useLiveOrders(refetch, initial.id);
  const { run, busy, error } = useOrderAction(refetch);

  const next = nextAction(order);
  const accepted = order.history.some((h) => h.status === "accepted");
  const delivery = order.fulfillment === "delivery";
  const tz = store.timezone;
  const end = [...order.history].reverse().find((h) => h.status === order.status);
  const hidden = <span className="font-normal text-muted">Shown after you accept</span>;
  const notShared = <span className="font-normal text-muted">Not shared (order not accepted)</span>;

  return (
    <main>
      <TopBar title={`Order #${order.id}`} fallback="/vendor/orders" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        {refreshFailed && <Notice tone="error">We couldn&apos;t refresh this order. Trying again…</Notice>}

        <section className={card} aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[19px] leading-snug font-bold" data-testid="vendor-order-title">
              {VENDOR_STATUS_TITLE[order.status]}
            </h2>
            <VendorStatusPill status={order.status} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-muted">
            <span>Customer wants it</span>
            <WantedPill requestedAt={order.requested_at} timeZone={tz} preorder={order.preorder} />
          </div>
          {(order.status === "declined" || order.status === "cancelled") && (
            <p className="mt-2 text-[14px] text-muted">
              {end?.changed_by === userId
                ? `Reason: ${end?.reason ?? "not given"}.`
                : "The customer cancelled this order before you answered."}
            </p>
          )}
          {error && (
            <div className="mt-3">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {(next || canDecline(order.status) || canCancel(order.status)) && (
            <div className="mt-4 grid gap-2.5">
              {next && (
                <Button block disabled={busy} onClick={() => run(order.id, next.status)}>
                  {busy ? "Saving…" : next.label}
                </Button>
              )}
              {canDecline(order.status) && (
                <Button block variant="secondary" disabled={busy} onClick={() => setSheet("decline")}>
                  Decline order
                </Button>
              )}
              {canCancel(order.status) && (
                <Button block variant="secondary" disabled={busy} onClick={() => setSheet("cancel")}>
                  Cancel order
                </Button>
              )}
            </div>
          )}
        </section>

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">Customer</h2>
          <dl className="grid gap-2.5 text-[15px]">
            <Detail label="Name">{order.customer_name}</Detail>
            <Detail label="Phone">
              {order.customer_phone ? (
                <a href={`tel:${order.customer_phone}`} className="-my-3 inline-block py-3 text-primary" data-testid="customer-phone">
                  {order.customer_phone}
                </a>
              ) : accepted ? (
                <span className="font-normal text-muted">Not given</span>
              ) : order.status === "pending" ? (
                hidden
              ) : (
                notShared
              )}
            </Detail>
            <Detail label={delivery ? "Deliver to" : "Getting it"}>
              {!delivery ? (
                "Pickup at your store"
              ) : order.delivery_address ? (
                <>
                  <span data-testid="delivery-address">{order.delivery_address}</span>
                  {order.delivery_lat != null && order.delivery_lng != null && (
                    <span className="mt-0.5 block text-[13.5px] font-normal text-muted" data-testid="delivery-spot">
                      {spotDistanceText(order.delivery_distance_m) ?? "Delivery pin"} ·{" "}
                      <a
                        href={spotMapLink(order.delivery_lat, order.delivery_lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="-my-3 inline-block py-3 font-semibold text-primary"
                      >
                        Open map
                      </a>
                    </span>
                  )}
                </>
              ) : order.status === "pending" ? (
                hidden
              ) : (
                notShared
              )}
            </Detail>
            <Detail label="Payment">{paymentText(order.fulfillment)}</Detail>
            {order.note && <Detail label="Note">{order.note}</Detail>}
            <Detail label="Wanted">{requestedText(order.requested_at, tz)}</Detail>
            <Detail label="Placed">{formatDateTime(order.created_at, tz)}</Detail>
          </dl>
          <div className="mt-4 empty:hidden">
            <ChatButton
              orderId={order.id}
              href={`/vendor/orders/${order.id}/chat`}
              label="Chat with customer"
              order={order}
              hasMessages={hasMessages}
            />
          </div>
        </section>

        {order.review && (
          <section className={`${card} pb-1`} data-testid="order-review">
            <h2 className="text-[17px] font-bold">Customer&apos;s review</h2>
            <VendorReview review={order.review} timeZone={tz} storeName={store.name} onReplied={refetch} />
          </section>
        )}

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">Items</h2>
          <ItemLines items={order.items} detailed />
          <div className="mt-3 border-t border-line pt-3">
            <Totals subtotal={order.subtotal} deliveryFee={order.delivery_fee} total={order.total} delivery={delivery} />
          </div>
        </section>

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">Status history</h2>
          <ol className="grid gap-2.5 text-[15px]">
            {order.history.map((h, i) => (
              <li key={i} className="grid grid-cols-[84px_1fr] gap-2.5">
                <span className="text-[13.5px] font-medium text-muted">{formatClock(h.created_at, tz)}</span>
                <span className="font-semibold">
                  {historyLabel(h, userId)}
                  {h.reason && <span className="block text-[13.5px] font-normal text-muted">Reason: {h.reason}</span>}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-col items-center pb-2">
          {/* Step 17: no-show, abusive or fake customer -> the Klows team checks it. */}
          <ReportButton targetType="order" targetId={order.id} action={submitReport} label="Report a problem" />
          {/* Step 20: no more orders from this customer at this store. */}
          <BlockCustomerButton orderId={order.id} customerName={order.customer_name} initialBlocked={blocked} />
          {isActive(order.status) && (
            <p className="text-center text-[12.5px] text-muted">
              {live ? "Live updates are on." : "Updates every 10 seconds."}
            </p>
          )}
        </div>
      </div>

      {sheet && (
        <ReasonSheet
          orderId={order.id}
          kind={sheet}
          open
          busy={busy}
          onClose={() => setSheet(null)}
          onConfirm={async (reason) => {
            const ok = await run(order.id, sheet === "decline" ? "declined" : "cancelled", reason);
            if (ok) setSheet(null);
          }}
        />
      )}
    </main>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] gap-2.5">
      <dt className="text-[13.5px] font-medium text-muted">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
