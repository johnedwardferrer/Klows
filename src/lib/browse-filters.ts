// Browse filters (Step 9): sort, distance, budget, open now, delivery, (Step 10) "Can
// serve my time", (Step 11) "Top rated" + "4 stars and up" and (Step 12) "Most popular"
// (sort=popular). Pure functions only, so the
// list, the map and the tests all use the same rules. The filters live in the URL
// (/browse?sort=price&km=3&max=200&open=1&del=1&serve=0&stars=4);
// radius and budget are also remembered in the browser (browse-prefs.ts).

import { formatPrice } from "./format.ts";
import type { Popularity } from "./recommendations.ts";
import { isNewStore } from "./reviews.ts";
import { REASON_ORDER, type Serve } from "./serve-time.ts";
import { canOrder, type NearbyVendor, type Product } from "./vendors.ts";

export const SORTS = [
  { id: "nearest", label: "Nearest" },
  { id: "price", label: "Lowest price" },
  { id: "rating", label: "Top rated" },
  { id: "popular", label: "Most popular" },
] as const;

// "4 stars and up" keeps stores with at least this average (and at least 3 reviews).
export const GOOD_RATING = 4;
export type SortId = (typeof SORTS)[number]["id"];

export const RADII_KM = [1, 3, 5, 10, 20] as const;
export const DEFAULT_KM = 10;

export const BUDGET_PRESETS = [100, 200, 300, 500] as const;
export const MAX_BUDGET = 99_999;

export type BrowseFilters = {
  sort: SortId;
  km: number;
  max: number | null; // "spend up to", in whole pesos; null = any
  open: boolean;
  delivery: boolean;
  // "Can serve my time" (on by default): stores that can't have the order ready by the
  // chosen time move to a separate "Can't serve at that time" list.
  serve: boolean;
  // "4 stars and up": only rated stores (3+ reviews) with an average of 4.0 or more.
  // "New" stores have no rating yet, so they are left out.
  stars4: boolean;
};

export const DEFAULT_FILTERS: BrowseFilters = {
  sort: "nearest",
  km: DEFAULT_KM,
  max: null,
  open: false,
  delivery: false,
  serve: true,
  stars4: false,
};

type Params = { get(name: string): string | null };

export function parseKm(value: string | null | undefined): number | null {
  const n = Number(value);
  return value && (RADII_KM as readonly number[]).includes(n) ? n : null;
}

// A budget is a whole number of pesos from 1 to MAX_BUDGET.
export function parseBudget(value: string | null | undefined): number | null {
  if (!value || !/^\d{1,6}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n >= 1 && n <= MAX_BUDGET ? n : null;
}

// The custom budget field: a number, or a message saying what's wrong.
export function checkCustomBudget(input: string): { value: number } | { error: string } {
  const text = input.trim().replace(/^₱/, "").replace(/,/g, "");
  if (!text) return { error: "Enter an amount, like 150." };
  if (!/^\d+$/.test(text)) return { error: "Use whole pesos only, like 150." };
  const n = Number(text);
  if (n < 1) return { error: "Enter at least ₱1." };
  if (n > MAX_BUDGET) return { error: `Enter ${formatPrice(MAX_BUDGET)} or less.` };
  return { value: n };
}

export function parseFilters(params: Params): BrowseFilters {
  const sort = params.get("sort");
  return {
    sort: SORTS.some((s) => s.id === sort) ? (sort as SortId) : DEFAULT_FILTERS.sort,
    km: parseKm(params.get("km")) ?? DEFAULT_KM,
    max: parseBudget(params.get("max")),
    open: params.get("open") === "1",
    delivery: params.get("del") === "1",
    serve: params.get("serve") !== "0",
    stars4: params.get("stars") === "4",
  };
}

// URL changes for these filters (null = remove the key, so defaults keep URLs short).
export function filtersToParams(f: BrowseFilters): Record<string, string | null> {
  return {
    sort: f.sort === DEFAULT_FILTERS.sort ? null : f.sort,
    km: f.km === DEFAULT_KM ? null : String(f.km),
    max: f.max === null ? null : String(f.max),
    open: f.open ? "1" : null,
    del: f.delivery ? "1" : null,
    serve: f.serve ? null : "0",
    stars: f.stars4 ? "4" : null,
  };
}

// Number shown on the Filters button: each setting that isn't the default.
export function activeFilterCount(f: BrowseFilters): number {
  return (
    Number(f.sort !== DEFAULT_FILTERS.sort) +
    Number(f.km !== DEFAULT_KM) +
    Number(f.max !== null) +
    Number(f.open) +
    Number(f.delivery) +
    Number(!f.serve) +
    Number(f.stars4)
  );
}

// "Spend up to ₱200"
export function budgetLabel(max: number): string {
  return `Spend up to ${formatPrice(max)}`;
}

// "5 vendors within 3 km" (+ " · Spend up to ₱200")
export function resultsLine(count: number, f: Pick<BrowseFilters, "km" | "max">): string {
  const base = `${count} ${count === 1 ? "vendor" : "vendors"} within ${f.km} km`;
  return f.max === null ? base : `${base} · ${budgetLabel(f.max)}`;
}

// The next bigger distance to suggest when nothing is found, or null at the largest.
export function nextRadius(km: number): number | null {
  return RADII_KM.find((r) => r > km) ?? null;
}

// "₱50 over your ₱200 budget", or null when the amount is within the budget.
export function overBudgetText(amount: number, max: number | null): string | null {
  if (max === null) return null;
  const over = Math.round((amount - max) * 100) / 100;
  return over > 0 ? `${formatPrice(over)} over your ${formatPrice(max)} budget` : null;
}

// Applies budget, open now, delivery, "Can serve my time" and sort to results that already
// passed the search and category (searchNearby). `menu` is every product of these vendors
// (used to check whether a store has food within the budget); `cat` is the chosen
// category, if any; `serves` says per vendor whether it can serve the chosen time
// (serveAll() in serve-time.ts). Distance is not checked here: nearby_vendors() already
// got the chosen radius.
// With "Can serve my time" on, `vendors` and `products` are only the stores that can serve;
// the others are in `cantServe` (closest to serving first). With it off, `cantServe` is empty.
// `ranks` (Step 12, from best_sellers() / popular_near_you()) is used by "Most popular".
export function applyFilters(
  found: { vendors: NearbyVendor[]; products: Product[] },
  menu: Product[],
  f: BrowseFilters,
  cat: string | null = null,
  serves?: Map<string, Serve>,
  ranks?: Popularity,
): { vendors: NearbyVendor[]; products: Product[]; cantServe: NearbyVendor[] } {
  const withinBudget = (p: Product) => f.max === null || p.price <= f.max;

  // Cheapest available food per vendor that fits the category and the budget.
  const cheapest = new Map<string, number>();
  for (const p of menu) {
    if (!p.is_available || (cat && p.category !== cat) || !withinBudget(p)) continue;
    const prev = cheapest.get(p.vendor_id);
    if (prev === undefined || p.price < prev) cheapest.set(p.vendor_id, p.price);
  }

  const keepVendor = (v: NearbyVendor) => {
    if (f.open && !canOrder(v)) return false;
    // Step 16: only stores that deliver to the customer's location (nearby_vendors() decides).
    if (f.delivery && !v.delivers_here) return false;
    if (f.max !== null && (v.min_order > f.max || !cheapest.has(v.id))) return false;
    if (f.stars4 && !hasGoodRating(v)) return false;
    return true;
  };

  const matching = found.vendors.filter(keepVendor);
  const split = f.serve && serves !== undefined;
  const serving = (v: NearbyVendor) => !split || serves?.get(v.id)?.ok === true;
  const vendors = matching.filter(serving);
  const rank = (v: NearbyVendor) => {
    const s = serves?.get(v.id);
    return s && !s.ok ? REASON_ORDER[s.reason] : 99;
  };
  const cantServe = matching.filter((v) => !serving(v)).sort((a, b) => rank(a) - rank(b));
  const kept = new Set(vendors.map((v) => v.id));
  const products = found.products.filter((p) => kept.has(p.vendor_id) && withinBudget(p));

  if (f.sort === "price") {
    // Array sort is stable, so equal prices stay nearest first.
    vendors.sort(
      (a, b) => (cheapest.get(a.id) ?? Infinity) - (cheapest.get(b.id) ?? Infinity),
    );
    products.sort((a, b) => a.price - b.price);
  } else if (f.sort === "rating") {
    vendors.sort(byRating);
    const order = new Map(vendors.map((v, i) => [v.id, i]));
    products.sort((a, b) => (order.get(a.vendor_id) ?? 0) - (order.get(b.vendor_id) ?? 0));
  } else if (f.sort === "popular") {
    // Most completed orders in the last 30 days first; the rest stay nearest first.
    return {
      vendors: byRank(vendors, (v) => ranks?.stores.get(v.id)),
      products: byRank(products, (p) => ranks?.products.get(p.id)),
      cantServe,
    };
  }
  return { vendors, products, cantServe };
}

// Ranked first (rank 1 first), the rest after in the order they were in. Stable.
export function byRank<T>(list: T[], rankOf: (x: T) => number | undefined): T[] {
  return list
    .map((x, i) => ({ x, i, r: rankOf(x) ?? Infinity }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((e) => e.x);
}

// "4 stars and up": a rated store (3+ reviews) with an average of 4.0 or more.
export function hasGoodRating(v: Pick<NearbyVendor, "rating_avg" | "rating_count">): boolean {
  return !isNewStore(v) && (v.rating_avg ?? 0) >= GOOD_RATING;
}

// "Top rated": highest average first, then more reviews. "New" stores (fewer than 3
// reviews) come after every rated store. Use with a stable sort, so ties stay nearest first.
export function byRating(
  a: Pick<NearbyVendor, "rating_avg" | "rating_count">,
  b: Pick<NearbyVendor, "rating_avg" | "rating_count">,
): number {
  const an = isNewStore(a);
  const bn = isNewStore(b);
  if (an !== bn) return an ? 1 : -1;
  if (an) return 0;
  return (b.rating_avg ?? 0) - (a.rating_avg ?? 0) || b.rating_count - a.rating_count;
}
