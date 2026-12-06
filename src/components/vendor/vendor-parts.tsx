"use client";

import Link from "next/link";
import { useState } from "react";
import { updateOrderStatus } from "@/app/vendor/actions";
import { ACTION_TIMEOUT_MS, SAVE_TIMEOUT_MESSAGE, TimeoutError, withTimeout } from "@/lib/timeout";
import { useChatUnread } from "@/components/chat/unread-provider";
import { UnreadPill } from "@/components/chat/unread-pill";
import { Icon } from "@/components/icons";
import { BellButton } from "@/components/notifications/bell-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { WantedPill } from "@/components/ui/order-parts";
import { Pill } from "@/components/ui/status-pill";
import { TabBar } from "@/components/ui/tab-bar";
import { ordersNeedingVendor } from "@/lib/chat";
import { formatClock, formatPrice } from "@/lib/format";
import { STATUS_TONE, itemSummary, paymentText, type OrderStatus } from "@/lib/orders";
import {
  REASONS,
  VENDOR_STATUS_TEXT,
  canDecline,
  nextAction,
  type MyStore,
  type Reason,
  type VendorOrder,
} from "@/lib/vendor-orders";
import { STATUS_LABEL, vendorStatus, type VendorStatus } from "@/lib/vendors";
import { useVendor } from "./vendor-provider";

// --- Tab bar ---

// Orders tab badge (Step 14): orders that are new or have unread chat messages (once each).
export function VendorTabBar() {
  const { orders } = useVendor();
  const { unread } = useChatUnread();
  const needYou = ordersNeedingVendor(orders, unread);
  return (
    <TabBar
      label="Vendor"
      tabs={[
        { href: "/vendor", label: "Dashboard", icon: "grid", match: ["/vendor"] },
        {
          href: "/vendor/orders",
          label: "Orders",
          icon: "receipt",
          match: ["/vendor/orders"],
          badge: needYou,
          badgeLabel: "orders need you",
        },
        { href: "/vendor/products", label: "Products", icon: "tag", match: ["/vendor/products"] },
        { href: "/vendor/store", label: "Store", icon: "store", match: ["/vendor/store"] },
      ]}
    />
  );
}

// --- Store status (what customers see) ---

export function storeStatus(store: MyStore): VendorStatus {
  return vendorStatus({
    is_open: store.is_open,
    open_now: store.open_now,
    full_today: store.orders_today >= store.daily_capacity,
  });
}

const STORE_TONE: Record<VendorStatus, "open" | "busy" | "neutral"> = {
  open: "open",
  preorder: "neutral",
  full: "busy",
  closed_now: "neutral",
  closed: "neutral",
};

export const STORE_WHY: Record<VendorStatus, string> = {
  open: "Customers can order from you now.",
  full: "You've reached today's order limit, so customers can't order. Raise the limit in Store if you can make more.",
  // get_my_vendor() has no opens_at, so the vendor's own status is never "preorder".
  preorder: "You're outside your opening hours. Customers can pre-order for later today.",
  closed_now:
    "You're taking orders, but it's outside your opening hours. Customers can't order now, but can pre-order for a time later today when you open again today.",
  closed: "Your store is switched off. Customers can see your menu but can't order.",
};

export function StorePill({ store }: { store: MyStore }) {
  const s = storeStatus(store);
  return <Pill tone={STORE_TONE[s]}>{STATUS_LABEL[s]}</Pill>;
}

// White header with the store name and how it looks to customers (prototype .vhead).
export function VendorHeader({ title }: { title?: string }) {
  const { store } = useVendor();
  return (
    <header className="border-b border-line bg-surface px-4 pt-4 pb-4">
      <div className="flex items-center gap-2.5">
        <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-primary-soft text-primary">
          <Icon name="store" className="h-6 w-6" />
        </span>
        {/* The status pill sits on the small line above the name, so the name gets the
            whole width (and up to 2 lines) instead of "Ate Lorna'…" at 360 px. */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[12.5px] font-medium text-muted">{title ?? "Your store"}</span>
            <StorePill store={store} />
          </div>
          <h1 className="mt-1 line-clamp-2 text-lg leading-tight font-bold break-words">{store.name}</h1>
        </div>
        <BellButton className="-mr-2" />
      </div>
    </header>
  );
}

export function LiveNote() {
  const { live, refreshFailed } = useVendor();
  return (
    <p className="py-2 text-center text-[12.5px] text-muted">
      {refreshFailed
        ? "We couldn't refresh. Trying again…"
        : live
          ? "Live updates are on."
          : "Updates every 10 seconds."}
    </p>
  );
}

export function VendorStatusPill({ status }: { status: OrderStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{VENDOR_STATUS_TEXT[status]}</Pill>;
}

// --- Changing an order's status ---

// Runs update_order_status() through the Server Action and then refreshes. Stops waiting
// after 15 s ("Couldn't save…") instead of staying on "Saving…" (src/lib/timeout.ts).
export function useOrderAction(afterChange?: () => unknown) {
  const { refresh } = useVendor();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(orderId: number, status: OrderStatus, reason?: Reason): Promise<boolean> {
    setBusy(true);
    setError("");
    let ok = false;
    let timedOut = false;
    try {
      const res = await withTimeout(updateOrderStatus(orderId, status, reason), ACTION_TIMEOUT_MS);
      ok = res.ok;
      if (!res.ok) setError(res.message);
    } catch (err) {
      timedOut = err instanceof TimeoutError;
      setError(timedOut ? SAVE_TIMEOUT_MESSAGE : "We couldn't update the order. Check your connection and try again.");
    }
    const refreshing = Promise.all([refresh(), afterChange?.()]).catch(() => {});
    // After a timeout the connection is in doubt: don't wait for the refresh too (it shows
    // the order as it really is once it answers).
    if (!timedOut) await refreshing;
    setBusy(false);
    return ok;
  }

  return { run, busy, error, clearError: () => setError("") };
}

// Sheet to decline (pending) or cancel (accepted/preparing) with one of the fixed reasons.
export function ReasonSheet({
  orderId,
  kind,
  open,
  busy,
  onClose,
  onConfirm,
}: {
  orderId: number;
  kind: "decline" | "cancel";
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: Reason) => void;
}) {
  const [reason, setReason] = useState<Reason | null>(null);
  const verb = kind === "decline" ? "Decline" : "Cancel";
  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setReason(null);
        onClose();
      }}
      title={`${verb} order #${orderId}?`}
    >
      <p className="mb-4 text-muted">Pick a reason. The customer will see it.</p>
      <fieldset className="mb-5 grid gap-2">
        <legend className="sr-only">Reason</legend>
        {REASONS.map((r) => (
          <label
            key={r}
            className={`flex min-h-[50px] cursor-pointer items-center gap-3 rounded-btn px-3.5 font-semibold ring-[1.5px] ring-inset ${
              reason === r ? "bg-primary-soft text-primary-dark ring-primary" : "ring-line"
            }`}
          >
            <input
              type="radio"
              name={`reason-${orderId}`}
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="h-5 w-5 accent-primary"
            />
            {r}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-2.5">
        <Button block disabled={!reason || busy} onClick={() => reason && onConfirm(reason)}>
          {busy ? "Saving…" : `${verb} order`}
        </Button>
        <Button block variant="neutral" onClick={onClose}>
          Go back
        </Button>
      </div>
    </BottomSheet>
  );
}

// --- Order card (prototype .ocard) ---

export function OrderCard({ order, timeZone }: { order: VendorOrder; timeZone: string }) {
  const next = nextAction(order);
  const { run, busy, error } = useOrderAction();
  const [declining, setDeclining] = useState(false);
  const isNew = order.status === "pending";
  const unread = useChatUnread().unread.get(order.id) ?? 0;

  return (
    <li
      data-testid={`order-card-${order.id}`}
      className={`rounded-card bg-surface shadow-card ${isNew ? "border-l-4 border-primary" : ""}`}
    >
      <Link href={`/vendor/orders/${order.id}`} className="block p-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-bold">#{order.id}</span>
              <WantedPill requestedAt={order.requested_at} timeZone={timeZone} preorder={order.preorder} />
            </div>
            {/* A long name is shortened, never the time. */}
            <div className="flex min-w-0 text-[13px] text-muted">
              <span className="truncate">{order.customer_name}</span>
              <span className="flex-none whitespace-pre"> · {formatClock(order.created_at, timeZone)}</span>
            </div>
          </div>
          <div className="flex flex-none flex-col items-end gap-1.5">
            <VendorStatusPill status={order.status} />
            <UnreadPill count={unread} />
          </div>
        </div>
        <p className="mt-2 line-clamp-2 text-[14px] text-muted">{itemSummary(order.items)}</p>
        <div className="mt-2 flex items-center justify-between gap-2 text-[13px]">
          <span className="flex min-w-0 items-center gap-1.5 text-muted">
            <Icon name={order.fulfillment === "delivery" ? "bike" : "store"} className="h-4 w-4" />
            <span className="truncate">
              {order.fulfillment === "delivery" ? "Delivery" : "Pickup"} · {paymentText(order.fulfillment)}
            </span>
          </span>
          <span className="flex-none text-[15px] font-bold">{formatPrice(order.total)}</span>
        </div>
      </Link>
      {next && (
        <div className="px-4 pb-4">
          {error && (
            <p role="alert" className="mb-2 text-[13px] font-semibold text-error-ink">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            {canDecline(order.status) && (
              <Button variant="secondary" className="flex-1 px-3" disabled={busy} onClick={() => setDeclining(true)}>
                Decline
              </Button>
            )}
            <Button className="flex-1 px-3" disabled={busy} onClick={() => run(order.id, next.status)}>
              {busy ? "Saving…" : next.label}
            </Button>
          </div>
        </div>
      )}
      {canDecline(order.status) && (
        <ReasonSheet
          orderId={order.id}
          kind="decline"
          open={declining}
          busy={busy}
          onClose={() => setDeclining(false)}
          onConfirm={async (reason) => {
            const ok = await run(order.id, "declined", reason);
            if (ok) setDeclining(false);
          }}
        />
      )}
    </li>
  );
}

export function OrderCards({ orders, empty }: { orders: VendorOrder[]; empty: string }) {
  const { store } = useVendor();
  if (!orders.length) {
    return <p className="rounded-card bg-surface p-4 text-[14px] text-muted shadow-card">{empty}</p>;
  }
  return (
    <ul className="grid grid-cols-1 gap-3">
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} timeZone={store.timezone} />
      ))}
    </ul>
  );
}
