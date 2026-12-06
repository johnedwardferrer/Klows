"use client";

import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/components/ui/notice";
import { SettingRow, Switch } from "@/components/ui/switch";
import { LiveNote, OrderCards, STORE_WHY, StorePill, VendorHeader, storeStatus } from "@/components/vendor/vendor-parts";
import { useVendor } from "@/components/vendor/vendor-provider";
import { formatPrice } from "@/lib/format";
import { completedToday, dashboardCounts, ordersIn } from "@/lib/vendor-orders";
import { changeOutsideSales, setStoreOpen } from "./actions";
import { Icon } from "@/components/icons";
import { RatingBadge } from "@/components/ui/stars";

export type ReviewStats = { rating_avg: number | null; rating_count: number; need_reply: number };

export function Dashboard({ reviews, welcome = false }: { reviews: ReviewStats | null; welcome?: boolean }) {
  const { store, orders } = useVendor();
  const counts = dashboardCounts(orders, store.timezone);
  const used = Math.min(store.orders_today, store.daily_capacity);
  const pct = Math.round((used / Math.max(1, store.daily_capacity)) * 100);
  const full = store.orders_today >= store.daily_capacity;
  const klowsToday = Math.max(0, store.orders_today - store.outside_today);

  return (
    <main>
      <VendorHeader title="Dashboard" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        {welcome && <WelcomeCard />}
        {store.suspended && <SuspendedNotice />}
        <OpenSwitchCard />

        <section aria-label="Today" className="grid grid-cols-2 gap-2.5">
          <Stat href="/vendor/orders?f=new" value={counts.new} label="New orders" hot={counts.new > 0} testId="stat-new" />
          <Stat href="/vendor/orders?f=active" value={counts.active} label="Active orders" testId="stat-active" />
          <Stat href="/vendor/orders?f=done" value={counts.completedToday} label="Completed today" testId="stat-done" />
          <Stat value={formatPrice(counts.sales)} label="Sales today" testId="stat-sales" />
        </section>

        <section className="rounded-card bg-surface p-4 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-bold">Today&apos;s order limit</h2>
            <span className="font-semibold">
              {Math.max(0, store.daily_capacity - store.orders_today)} of {store.daily_capacity} left
            </span>
          </div>
          <div
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-line"
            role="meter"
            aria-label="Orders used today"
            aria-valuemin={0}
            aria-valuemax={store.daily_capacity}
            aria-valuenow={used}
          >
            <span className={`block h-full rounded-full ${full ? "bg-busy" : "bg-open"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-[13px] text-muted" data-testid="limit-text">
            {klowsToday} Klows {klowsToday === 1 ? "order" : "orders"}
            {store.outside_today > 0 && ` + ${store.outside_today} sold outside Klows`} today. Declined and
            cancelled orders don&apos;t count.{" "}
            <Link href="/vendor/store" className="-my-3 inline-block py-3 font-semibold text-primary">
              Change limit
            </Link>
          </p>
        </section>
      </div>

      <div className="mt-4 px-4">
        <OutsideSalesCard />
      </div>

      <div className="mt-4 grid gap-4 px-4">
        <ReviewsCard stats={reviews} />
        <InsightsCard />
      </div>

      <Section title="New orders" testId="section-new">
        <OrderCards orders={ordersIn(orders, "new")} empty="No new orders right now. New orders from customers show up here." />
      </Section>
      <Section title="Active orders">
        <OrderCards orders={ordersIn(orders, "active")} empty="Nothing in progress." />
      </Section>
      <Section title="Completed today">
        <OrderCards orders={completedToday(orders, store.timezone)} empty="No completed orders yet today." />
      </Section>
      <LiveNote />
    </main>
  );
}

// "Sold outside Klows": walk-in and Messenger sales today, with − and + buttons. They use
// up today's order limit like Klows orders, so customers see "Full today" when the limit
// is reached. Starts again at 0 each day (the store's own day).
function OutsideSalesCard() {
  const { store, patchStore, refresh } = useVendor();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function change(delta: 1 | -1) {
    if (saving) return;
    const before = { outside_today: store.outside_today, orders_today: store.orders_today };
    if (delta === -1 && before.outside_today === 0) return;
    setSaving(true);
    setError("");
    patchStore({ outside_today: before.outside_today + delta, orders_today: before.orders_today + delta });
    try {
      const res = await changeOutsideSales(delta);
      if (!res.ok) {
        patchStore(before);
        setError(res.message);
      }
    } catch {
      patchStore(before);
      setError("We couldn't save that. Check your connection and try again.");
    }
    await refresh();
    setSaving(false);
  }

  const btn =
    "grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card disabled:opacity-40 active:scale-95";
  return (
    <section className="rounded-card bg-surface p-4 shadow-card" aria-labelledby="outside-title">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="outside-title" className="text-[17px] font-bold">
            Sold outside Klows
          </h2>
          <p className="text-[13px] text-muted">Walk-in and Messenger sales today.</p>
        </div>
        <div className="inline-flex flex-none items-center rounded-full bg-line p-[3px]">
          <button
            type="button"
            onClick={() => change(-1)}
            disabled={saving || store.outside_today === 0}
            aria-label="One less sale outside Klows"
            className={btn}
            data-testid="outside-minus"
          >
            <Icon name="minus" className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-lg font-bold" aria-live="polite" data-testid="outside-count">
            {store.outside_today}
          </span>
          <button
            type="button"
            onClick={() => change(1)}
            disabled={saving || store.outside_today >= 999}
            aria-label="One more sale outside Klows"
            className={btn}
            data-testid="outside-plus"
          >
            <Icon name="plus" className="h-4 w-4" />
          </button>
        </div>
      </div>
      <p className="mt-2.5 text-[12.5px] text-muted">
        These count toward today&apos;s order limit, so Klows stops taking orders when you&apos;re full.
      </p>
      {error && (
        <div className="mt-2.5">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </section>
  );
}

// "Taking orders" switch and what customers see right now (prototype availability rows).
export function OpenSwitchCard() {
  const { store, patchStore, refresh } = useVendor();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function toggle(open: boolean) {
    setSaving(true);
    setError("");
    const before = store.is_open;
    patchStore({ is_open: open, open_now: open && store.open_now });
    try {
      const res = await setStoreOpen(open);
      if (!res.ok) {
        patchStore({ is_open: before });
        setError(res.message);
      }
    } catch {
      patchStore({ is_open: before });
      setError("We couldn't change that. Check your connection and try again.");
    }
    await refresh();
    setSaving(false);
  }

  return (
    <section className="rounded-card bg-surface px-4 py-1 shadow-card">
      <SettingRow
        title="Taking orders"
        text={store.is_open ? "Turn off when you're not selling today." : "Turn on to let customers order."}
      >
        <Switch checked={store.is_open} onChange={toggle} disabled={saving} label="Taking orders" id="open-switch" />
      </SettingRow>
      <SettingRow title="What customers see now" text={<span data-testid="store-why">{STORE_WHY[storeStatus(store)]}</span>}>
        <StorePill store={store} />
      </SettingRow>
      {error && (
        <div className="pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </section>
  );
}

function Stat({
  value,
  label,
  href,
  hot,
  testId,
}: {
  value: number | string;
  label: string;
  href?: string;
  hot?: boolean;
  testId: string;
}) {
  const body = (
    <>
      <b className="block text-[26px] leading-tight font-bold tabular-nums" data-testid={testId}>
        {value}
      </b>
      <span className={`text-[13px] font-semibold ${hot ? "text-white/90" : "text-muted"}`}>{label}</span>
    </>
  );
  const cls = `block min-h-[80px] rounded-card p-3.5 shadow-card ${hot ? "bg-primary text-white" : "bg-surface"}`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:shadow-raised active:scale-[.99]`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="mt-8 px-4" data-testid={testId}>
      <h2 className="mb-3 text-[17px] font-bold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

// Step 11: link to the Reviews screen with the rating and how many reviews need a reply.
function ReviewsCard({ stats }: { stats: ReviewStats | null }) {
  return (
    <Link
      href="/vendor/reviews"
      className="flex min-h-11 items-center gap-3 rounded-card bg-surface p-4 shadow-card active:scale-[.99]"
      data-testid="reviews-card"
    >
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] font-bold">Reviews</h2>
        {stats ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[14px] text-muted">
            {stats.rating_count ? <RatingBadge rating={stats} className="text-ink" /> : "No reviews yet"}
            {stats.need_reply > 0 && (
              <span className="font-semibold text-primary">
                · {stats.need_reply} {stats.need_reply === 1 ? "needs" : "need"} a reply
              </span>
            )}
          </p>
        ) : (
          <p className="mt-0.5 text-[14px] text-muted">See what customers say and reply.</p>
        )}
      </div>
      <Icon name="chev" className="h-5 w-5 text-muted" />
    </Link>
  );
}

// Step 12: link to the Insights screen (sales, orders per day, top items, busiest hours,
// repeat customers).
function InsightsCard() {
  return (
    <Link
      href="/vendor/insights"
      className="flex min-h-11 items-center gap-3 rounded-card bg-surface p-4 shadow-card active:scale-[.99]"
      data-testid="insights-card"
    >
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] font-bold">Insights</h2>
        <p className="mt-0.5 text-[14px] text-muted">Sales, top items, busiest hours and repeat customers.</p>
      </div>
      <Icon name="chev" className="h-5 w-5 text-muted" />
    </Link>
  );
}

// Shown once, right after "Set up your store" (Step 13). A store with no food doesn't show
// to customers (nearby_vendors() leaves it out), so food comes first.
// Step 17: Klows suspended this store. Customers can't find it or order; orders already
// placed can still be finished.
function SuspendedNotice() {
  return (
    <section className="rounded-card bg-busy-soft p-4 text-busy-ink" role="alert" data-testid="store-suspended">
      <h2 className="text-[17px] font-bold">Your store is suspended</h2>
      <p className="mt-1 text-[14px] leading-snug">
        Klows suspended your store after a report. Customers can&apos;t see it or place new orders. You can still
        finish the orders you already have. If you think this is a mistake, contact the Klows team.
      </p>
    </section>
  );
}

function WelcomeCard() {
  return (
    <section className="rounded-card bg-primary-soft p-4" data-testid="welcome-card">
      <h2 className="text-[17px] font-bold text-primary-dark">Your store is ready</h2>
      <ol className="mt-2 grid list-decimal gap-1 pl-5 text-[14px] text-ink">
        <li>Add your food in Products. Customers nearby see your store once it has food.</li>
        <li>Turn on &quot;Taking orders&quot; below when you&apos;re ready.</li>
      </ol>
      <Link href="/vendor/products/new" className="mt-3 flex min-h-11 items-center gap-1.5 font-semibold text-primary">
        <Icon name="plus" className="h-4 w-4" />
        Add your first product
      </Link>
    </section>
  );
}
