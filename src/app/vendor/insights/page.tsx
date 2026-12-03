import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { formatPrice } from "@/lib/format";
import {
  barPercent,
  busiestHour,
  dayLabels,
  hourLabel,
  parseInsights,
  plural,
  repeatText,
  totalFor,
  type Insights,
} from "@/lib/insights";

export const metadata: Metadata = { title: "Insights · Klows" };

const card = "rounded-card bg-surface p-4 shadow-card";

// Step 12: the vendor's own numbers from vendor_insights() (plain SQL counts, in the
// store's time zone): sales today / 7 / 30 days, orders per day, top items, busiest hours
// and repeat customers. Reached from the Dashboard's Insights card.
export default async function VendorInsightsPage() {
  const { supabase } = await requireRole("vendor");
  const { data, error } = await supabase.rpc("vendor_insights");

  // The layout already shows "Set up your store" for an account without a store.
  if (error?.message.includes("STORE_NOT_FOUND")) return null;
  if (error) {
    console.error("Loading insights failed:", error.message);
    return (
      <main>
        <TopBar title="Insights" fallback="/vendor" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your numbers"
          actions={
            <Link href="/vendor/insights" className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }

  const ins = parseInsights(data);
  const month = totalFor(ins, 30);

  return (
    <main className="pb-6">
      <TopBar title="Insights" fallback="/vendor" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        <SalesCard ins={ins} />
        {month.orders === 0 ? (
          <EmptyState emoji="📊" tone="lilac" title="No completed orders yet">
            Your orders per day, top items, busiest hours and repeat customers show here after your first
            completed order.
          </EmptyState>
        ) : (
          <>
            <PerDayCard ins={ins} />
            <TopItemsCard ins={ins} />
            <HoursCard ins={ins} />
            <RepeatCard ins={ins} />
          </>
        )}
        <p className="px-1 text-[12.5px] text-muted">
          Completed Klows orders only. Times and days are in your store&apos;s time zone ({ins.timezone}).
        </p>
      </div>
    </main>
  );
}

function SalesCard({ ins }: { ins: Insights }) {
  const tiles = [
    { label: "Today", t: totalFor(ins, 1), id: "today" },
    { label: "Last 7 days", t: totalFor(ins, 7), id: "7d" },
    { label: "Last 30 days", t: totalFor(ins, 30), id: "30d" },
  ];
  return (
    <section className={card} aria-labelledby="sales-title">
      <h2 id="sales-title" className="text-[17px] font-bold">
        Sales
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {tiles.map(({ label, t, id }) => (
          <div key={id} className="min-w-0 rounded-btn bg-bg px-2.5 py-2.5">
            <div className="text-xs font-semibold text-muted">{label}</div>
            <div className="mt-0.5 truncate text-[17px] font-bold" data-testid={`sales-${id}`}>
              {formatPrice(t.sales)}
            </div>
            <div className="text-[12.5px] text-muted" data-testid={`orders-${id}`}>
              {plural(t.orders, "order")}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 rounded-btn bg-bg px-3 py-2.5">
        <span className="text-[14px] font-semibold">Sold outside Klows today</span>
        <span className="text-[15px] font-bold" data-testid="outside-today">
          {ins.outside_today}
        </span>
      </div>
      <p className="mt-2 text-[12.5px] text-muted">
        Sales outside Klows (walk-in, Messenger) aren&apos;t in the sales numbers above. They only count toward
        your daily order limit.
      </p>
    </section>
  );
}

function PerDayCard({ ins }: { ins: Insights }) {
  const max = Math.max(0, ...ins.per_day.map((d) => d.orders));
  const first = ins.per_day[0];
  const last = ins.per_day[ins.per_day.length - 1];
  return (
    <section className={card} aria-labelledby="days-title">
      <h2 id="days-title" className="text-[17px] font-bold">
        Orders per day
      </h2>
      {first && last && (
        <p className="text-[13px] text-muted">
          Last 14 days, {dayLabels(first.date).short} – {dayLabels(last.date).short}
        </p>
      )}
      <ol className="mt-3 flex h-[150px] items-stretch gap-1" data-testid="per-day">
        {ins.per_day.map((d) => {
          const today = d.date === ins.today;
          const { weekday, short } = dayLabels(d.date);
          return (
            <li key={d.date} className="flex min-w-0 flex-1 flex-col items-center">
              <span className="sr-only">
                {weekday} {short}
                {today && " (today)"}: {plural(d.orders, "order")}
              </span>
              <div className="flex w-full flex-1 flex-col items-center justify-end" aria-hidden="true">
                <span className={`text-[11px] leading-tight ${today ? "font-bold text-ink" : "text-muted"}`}>
                  {d.orders > 0 ? d.orders : ""}
                </span>
                <span
                  className={`mt-0.5 block w-full rounded-t-[4px] ${today ? "bg-primary" : "bg-primary/40"}`}
                  style={{ height: `${barPercent(d.orders, max)}%` }}
                />
              </div>
              <span
                className={`mt-1 text-[10.5px] leading-none ${today ? "font-bold text-primary" : "text-muted"}`}
                aria-hidden="true"
              >
                {weekday.slice(0, 1)}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[12.5px] text-muted">The darker bar is today.</p>
    </section>
  );
}

function TopItemsCard({ ins }: { ins: Insights }) {
  const max = Math.max(0, ...ins.top_items.map((t) => t.qty));
  return (
    <section className={card} aria-labelledby="top-title">
      <h2 id="top-title" className="text-[17px] font-bold">
        Top items
      </h2>
      <p className="text-[13px] text-muted">Most sold in the last 30 days.</p>
      <ol className="mt-3 grid grid-cols-1 gap-3" data-testid="top-items">
        {ins.top_items.map((t, i) => (
          <li key={`${t.name}-${i}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[14.5px] font-semibold">
                {i + 1}. {t.name}
              </span>
              <span className="flex-none text-[13px] text-muted">
                {t.qty} sold · {formatPrice(t.sales)}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span className="block h-full rounded-full bg-primary/70" style={{ width: `${barPercent(t.qty, max)}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HoursCard({ ins }: { ins: Insights }) {
  const max = Math.max(0, ...ins.hours.map((h) => h.orders));
  const top = busiestHour(ins.hours);
  return (
    <section className={card} aria-labelledby="hours-title">
      <h2 id="hours-title" className="text-[17px] font-bold">
        Busiest hours
      </h2>
      <p className="text-[13px] text-muted">
        When orders came in, last 30 days.
        {top !== null && (
          <>
            {" "}
            Busiest: <b className="font-semibold text-ink" data-testid="busiest-hour">{hourLabel(top)}</b>.
          </>
        )}
      </p>
      <ol className="mt-3 grid gap-2" data-testid="hours">
        {ins.hours.map((h) => {
          const best = h.hour === top;
          return (
            <li key={h.hour} className="grid grid-cols-[112px_1fr_28px] items-center gap-2 text-[13px]">
              <span className={best ? "font-bold" : "text-muted"}>{hourLabel(h.hour)}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <span
                  className={`block h-full rounded-full ${best ? "bg-primary" : "bg-primary/40"}`}
                  style={{ width: `${barPercent(h.orders, max)}%` }}
                />
              </span>
              <span className={`text-right ${best ? "font-bold" : ""}`}>{h.orders}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RepeatCard({ ins }: { ins: Insights }) {
  const pct = ins.customers ? Math.round((ins.repeat_customers / ins.customers) * 100) : 0;
  return (
    <section className={card} aria-labelledby="repeat-title">
      <h2 id="repeat-title" className="text-[17px] font-bold">
        Repeat customers
      </h2>
      <p className="mt-1 text-[14.5px]" data-testid="repeat-text">
        {repeatText(ins.customers, ins.repeat_customers)}
      </p>
      {ins.customers > 0 && (
        <>
          <div
            className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-line"
            role="meter"
            aria-label="Customers who ordered more than once"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[12.5px] text-muted">{pct}% came back in the last 30 days.</p>
        </>
      )}
    </section>
  );
}
