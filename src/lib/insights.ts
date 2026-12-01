// Vendor Insights (Step 12): the shape returned by vendor_insights() and the small rules
// for showing it (bar sizes, labels, texts). Pure functions only (tested by test:insights).
// The database does the counting, in the store's time zone; nothing here re-counts orders.

import { formatTime } from "./format.ts";

export type Totals = { days: 1 | 7 | 30; orders: number; sales: number };
export type DayCount = { date: string; orders: number; sales: number }; // date = "YYYY-MM-DD", store's local day
export type TopItem = { name: string; qty: number; orders: number; sales: number };
export type HourCount = { hour: number; orders: number }; // 0-23, local hour the order was placed

export type Insights = {
  timezone: string;
  today: string;
  totals: Totals[]; // today, last 7 days, last 30 days
  per_day: DayCount[]; // the last 14 days, oldest first, today last (days with no orders = 0)
  top_items: TopItem[]; // up to 5, most sold first
  hours: HourCount[]; // only hours with orders, earliest first
  customers: number; // different customers with a completed order in the last 30 days
  repeat_customers: number; // of those, how many had 2 or more
  outside_today: number; // "Sold outside Klows" today (not in the sales numbers)
};

// jsonb numbers can arrive as strings (numeric); make every number a number.
export function parseInsights(raw: unknown): Insights {
  const r = (raw ?? {}) as Record<string, unknown>;
  const list = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    timezone: String(r.timezone ?? ""),
    today: String(r.today ?? ""),
    totals: list<Totals>(r.totals).map((t) => ({ days: n(t.days) as Totals["days"], orders: n(t.orders), sales: n(t.sales) })),
    per_day: list<DayCount>(r.per_day).map((d) => ({ date: String(d.date), orders: n(d.orders), sales: n(d.sales) })),
    top_items: list<TopItem>(r.top_items).map((t) => ({ name: String(t.name), qty: n(t.qty), orders: n(t.orders), sales: n(t.sales) })),
    hours: list<HourCount>(r.hours).map((h) => ({ hour: n(h.hour), orders: n(h.orders) })),
    customers: n(r.customers),
    repeat_customers: n(r.repeat_customers),
    outside_today: n(r.outside_today),
  };
}

export function totalFor(i: Pick<Insights, "totals">, days: Totals["days"]): Totals {
  return i.totals.find((t) => t.days === days) ?? { days, orders: 0, sales: 0 };
}

// Bar length in percent of the biggest value. A bar with something in it is at least 4%,
// so a small day is still visible next to a busy one; an empty one is 0.
export function barPercent(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(4, Math.round((value / max) * 100));
}

// "2026-12-01" -> "Tue" and "Dec 1" (the date is already the store's local day).
export function dayLabels(date: string): { weekday: string; short: string } {
  const d = new Date(`${date}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(d);
  return { weekday: fmt({ weekday: "short" }), short: fmt({ month: "short", day: "numeric" }) };
}

// 18 -> "6 PM – 7 PM"; 23 -> "11 PM – 12 AM"; 0 -> "12 AM – 1 AM"
export function hourLabel(hour: number): string {
  return `${formatTime(`${hour}:00`)} – ${formatTime(`${hour + 1}:00`)}`;
}

// The hour with the most orders (the earliest one on a tie), or null with no orders.
export function busiestHour(hours: HourCount[]): number | null {
  let best: HourCount | null = null;
  for (const h of hours) if (h.orders > 0 && (!best || h.orders > best.orders)) best = h;
  return best?.hour ?? null;
}

// "4 of 12 customers ordered more than once" / "1 customer, no repeat orders yet".
export function repeatText(customers: number, repeat: number): string {
  if (customers === 0) return "No customers in the last 30 days yet.";
  const who = `${customers} ${customers === 1 ? "customer" : "customers"}`;
  if (repeat === 0) return `${who}, no repeat orders yet.`;
  return `${repeat} of ${who} ordered more than once.`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
