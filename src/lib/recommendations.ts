// Recommendations (Step 12): Home's Order again, Best sellers, Most loved and Popular near
// you, the "Best seller" badge, and the ranks behind Browse's "Most popular" sort. Pure
// functions only (tested by test:insights). The numbers come from plain SQL counts
// (best_sellers(), store_best_sellers(), popular_near_you(), order_again()); the public
// functions return ranks only, never how many orders a store or a dish had.

import { byRank, byRating, hasGoodRating } from "./browse-filters.ts";
import { canOrder, type NearbyVendor, type Product } from "./vendors.ts";

// best_sellers(): food ordered in 2+ completed orders in the last 30 days.
// sales_rank = across the stores in range (1 = most ordered); store_rank = within its store.
export type ProductRank = { product_id: string; vendor_id: string; sales_rank: number; store_rank: number };
// popular_near_you(): stores with completed orders in the last 30 days (1 = most).
export type StoreRank = { vendor_id: string; popular_rank: number };
// order_again(): food from the customer's own completed orders.
export type PastItem = { product_id: string; vendor_id: string; last_ordered_at: string };

// A store's top 3 food gets the "Best seller" badge.
export const BEST_SELLER_TOP = 3;
export const HOME_FOOD_LIMIT = 8;
export const HOME_STORE_LIMIT = 6;

// Product ids with the "Best seller" badge.
export function bestSellerIds(ranks: Pick<ProductRank, "product_id" | "store_rank">[]): Set<string> {
  return new Set(ranks.filter((r) => r.store_rank <= BEST_SELLER_TOP).map((r) => r.product_id));
}

export type Popularity = { products: Map<string, number>; stores: Map<string, number> };

// Ranks by id, for "Most popular" in Browse.
export function popularity(bestSellers: ProductRank[], popular: StoreRank[]): Popularity {
  return {
    products: new Map(bestSellers.map((r) => [r.product_id, r.sales_rank])),
    stores: new Map(popular.map((r) => [r.vendor_id, r.popular_rank])),
  };
}

type Nearby = { vendors: NearbyVendor[]; products: Product[] };
export type FoodPick = { product: Product; vendor: NearbyVendor };

// Food that can be ordered right now first; otherwise the given order stays.
function orderableFirst(list: FoodPick[]): FoodPick[] {
  const ok = (x: FoodPick) => Number(x.product.is_available && canOrder(x.vendor));
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => ok(b.x) - ok(a.x) || a.i - b.i)
    .map((e) => e.x);
}

function picks(ids: string[], data: Nearby, limit: number): FoodPick[] {
  const products = new Map(data.products.map((p) => [p.id, p]));
  const vendors = new Map(data.vendors.map((v) => [v.id, v]));
  const out: FoodPick[] = [];
  for (const id of ids) {
    const product = products.get(id);
    const vendor = product && vendors.get(product.vendor_id);
    if (product && vendor) out.push({ product, vendor });
  }
  return orderableFirst(out).slice(0, limit);
}

// Home "Best sellers": the most ordered food near the customer.
export function homeBestSellers(ranks: ProductRank[], data: Nearby, limit = HOME_FOOD_LIMIT): FoodPick[] {
  const ids = [...ranks].sort((a, b) => a.sales_rank - b.sales_rank).map((r) => r.product_id);
  return picks(ids, data, limit);
}

// Home "Order again": food from the customer's own past orders, most recent first, only
// from stores in range (so it can be shown with the store's status).
export function homeOrderAgain(items: PastItem[], data: Nearby, limit = HOME_FOOD_LIMIT): FoodPick[] {
  const ids = [...items]
    .sort((a, b) => Date.parse(b.last_ordered_at) - Date.parse(a.last_ordered_at))
    .map((x) => x.product_id);
  return picks([...new Set(ids)], data, limit);
}

// Home "Most loved": rated stores (3+ reviews) averaging 4.0 or more, best first
// (the same rule as Browse's "4 stars and up" and "Top rated").
export function mostLoved(vendors: NearbyVendor[], limit = HOME_STORE_LIMIT): NearbyVendor[] {
  return vendors.filter(hasGoodRating).sort(byRating).slice(0, limit);
}

// Home "Popular near you": stores with the most completed orders in the last 30 days.
export function popularNearYou(vendors: NearbyVendor[], ranks: StoreRank[], limit = HOME_STORE_LIMIT): NearbyVendor[] {
  const rank = new Map(ranks.map((r) => [r.vendor_id, r.popular_rank]));
  return byRank(
    vendors.filter((v) => rank.has(v.id)),
    (v) => rank.get(v.id),
  ).slice(0, limit);
}
