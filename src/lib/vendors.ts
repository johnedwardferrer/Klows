import type { SupabaseClient } from "@supabase/supabase-js";
import { NEARBY_RADIUS_M } from "./config.ts";
import { formatPrice, formatTime } from "./format.ts";
import type { ProductRank, StoreRank } from "./recommendations.ts";
import { clock } from "./serve-time.ts";

// Shapes returned by nearby_vendors() / get_vendor() and the products table, plus the
// rules for showing a vendor's status. Used on the server and in the browser.

export type NearbyVendor = {
  id: string;
  name: string;
  vendor_type: string | null;
  tagline: string | null;
  area: string | null;
  city: string | null;
  region: string | null;
  country_code: string;
  timezone: string;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  min_order: number;
  prep_minutes: number;
  is_open: boolean;
  open_now: boolean;
  full_today: boolean;
  approx_lat: number;
  approx_lng: number;
  distance_m: number;
  // Step 11: average stars (1 decimal; null with no reviews) and number of reviews.
  // Fewer than 3 reviews = "New" (src/lib/reviews.ts).
  rating_avg: number | null;
  rating_count: number;
  // Step 16: how far the store delivers, and whether it delivers to the customer's location
  // (false when it doesn't deliver at all). src/lib/delivery.ts labels it.
  delivery_radius_km: number;
  delivers_here: boolean;
  // A made-up seeded store ("Demo store" label). Set only by the seed; never for sign-ups.
  is_demo: boolean;
  // Step 21: the store's next opening later today (ISO time) while it is switched on but
  // outside its hours; null otherwise. Such a store takes pre-orders for later today.
  opens_at: string | null;
};

// get_vendor() has no customer location, so no distance or delivers_here (the storefront
// and checkout ask delivery_check() from the browser).
export type StoreVendor = Omit<NearbyVendor, "distance_m" | "delivers_here"> & {
  description: string | null;
  contact_phone: string | null;
};

export type Product = {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
  emoji: string;
  photo_url: string | null;
  is_available: boolean;
  popular: boolean;
  // Step 10b: the product has option groups (size, add-ons...), so the mango "+" opens the
  // product page instead of adding straight away.
  has_options: boolean;
  // The name of a required option group with no available option left, or null. Such a
  // product can't be ordered (place_order() returns OPTION_UNAVAILABLE).
  options_blocked: string | null;
};

// A products row as selected with PRODUCT_COLUMNS (before numericProduct).
export type ProductRow = Omit<Product, "has_options" | "options_blocked"> & {
  option_groups?: { name: string; required: boolean; sort_order: number; options: { is_available: boolean }[] | null }[] | null;
};

export type Hours = { day_of_week: number; opens: string; closes: string };
export type VendorHours = Hours & { vendor_id: string };

// Always list columns (CLAUDE.md: never select('*') on vendors or orders).
// option_groups(...) is only to know has_options / options_blocked (see numericProduct).
export const PRODUCT_COLUMNS =
  "id, vendor_id, name, description, price, category, emoji, photo_url, is_available, popular, option_groups(name, required, sort_order, options(is_available))";

export type VendorStatus = "open" | "preorder" | "full" | "closed_now" | "closed";

type StatusFields = Pick<NearbyVendor, "is_open" | "open_now" | "full_today"> & { opens_at?: string | null };

// open: taking orders now. preorder (Step 21): switched on, outside its hours now, opens
// later today: pre-orders for later today only. full: daily limit reached. closed_now:
// switched on but no more hours today. closed: the vendor switched the store off. The
// database decides these (open_now, full_today, opens_at); the UI only labels them.
// place_order() checks them again.
export function vendorStatus(v: StatusFields): VendorStatus {
  if (!v.is_open) return "closed";
  if (!v.open_now) return v.opens_at ? (v.full_today ? "full" : "preorder") : "closed_now";
  if (v.full_today) return "full";
  return "open";
}

// Open right now (ASAP orders, the "Open now" filter). Pre-order stores are not.
export function canOrder(v: StatusFields): boolean {
  return vendorStatus(v) === "open";
}

// Food can go in the cart: open now, or (Step 21) taking pre-orders for later today.
export function canAddToCart(v: StatusFields): boolean {
  const s = vendorStatus(v);
  return s === "open" || s === "preorder";
}

export const STATUS_LABEL: Record<VendorStatus, string> = {
  open: "Open",
  preorder: "Pre-order",
  full: "Full for today",
  closed_now: "Closed now",
  closed: "Closed",
};

export const STATUS_WHY: Record<VendorStatus, string> = {
  open: "",
  preorder: "This store is closed right now. You can pre-order for later today: pick a time.",
  full: "This store has reached its order limit for today. Try again tomorrow.",
  closed_now: "This store is outside its opening hours right now.",
  closed: "This store is closed and not taking orders right now.",
};

// "Opens 10:00 AM" (the store's time zone), for a pre-order store's status pill.
export function opensText(opensAt: string, timeZone: string): string {
  return `Opens ${clock(new Date(opensAt), timeZone)}`;
}

export type NearbyData = {
  vendors: NearbyVendor[];
  products: Product[];
  hours: VendorHours[];
  // Step 12: ranks only (best_sellers(), popular_near_you()); empty when they fail to load.
  bestSellers: ProductRank[];
  popular: StoreRank[];
};

// Vendors within radiusM of the customer (NEARBY_RADIUS_M by default; Browse passes the
// chosen distance), nearest first, with their products and weekly hours (for "Ready by"
// and "Can't serve at that time", serve-time.ts), and (Step 12) the best-seller and
// popular-store ranks in the same radius. Home, Browse (list) and the map all load data
// through this one function.
export async function fetchNearby(
  supabase: SupabaseClient,
  lat: number,
  lng: number,
  radiusM: number = NEARBY_RADIUS_M,
): Promise<NearbyData> {
  const area = { lat, lng, radius_m: radiusM };
  const { data, error } = await supabase.rpc("nearby_vendors", area);
  if (error) throw new Error(error.message);
  const vendors = ((data ?? []) as NearbyVendor[]).map(numericVendor);
  if (!vendors.length) return { vendors, products: [], hours: [], bestSellers: [], popular: [] };

  const ids = vendors.map((v) => v.id);
  const [productsRes, hoursRes, bestRes, popularRes] = await Promise.all([
    supabase.from("products").select(PRODUCT_COLUMNS).in("vendor_id", ids).order("name"),
    supabase.from("operating_hours").select("vendor_id, day_of_week, opens, closes").in("vendor_id", ids),
    supabase.rpc("best_sellers", area),
    supabase.rpc("popular_near_you", area),
  ]);
  if (productsRes.error) throw new Error(productsRes.error.message);
  if (hoursRes.error) throw new Error(hoursRes.error.message);
  // The ranks are extras: without them the lists still work, just unsorted by popularity.
  if (bestRes.error) console.error("Loading best sellers failed:", bestRes.error.message);
  if (popularRes.error) console.error("Loading popular stores failed:", popularRes.error.message);
  return {
    vendors,
    products: ((productsRes.data ?? []) as ProductRow[]).map(customerProduct),
    hours: (hoursRes.data ?? []) as VendorHours[],
    bestSellers: bestRes.error ? [] : ((bestRes.data ?? []) as ProductRank[]),
    popular: popularRes.error ? [] : ((popularRes.data ?? []) as StoreRank[]),
  };
}

// Weekly hours grouped by store.
export function hoursByVendor(hours: VendorHours[]): Map<string, Hours[]> {
  const map = new Map<string, Hours[]>();
  for (const h of hours) {
    const list = map.get(h.vendor_id) ?? [];
    list.push(h);
    map.set(h.vendor_id, list);
  }
  return map;
}

// Postgres numeric columns can arrive as strings; make them numbers.
export function numericVendor<T extends Pick<NearbyVendor, "delivery_fee" | "min_order">>(v: T): T {
  const r = v as T & Partial<Pick<NearbyVendor, "rating_avg" | "rating_count">>;
  return {
    ...v,
    delivery_fee: Number(v.delivery_fee),
    min_order: Number(v.min_order),
    rating_avg: r.rating_avg == null ? null : Number(r.rating_avg),
    rating_count: Number(r.rating_count ?? 0),
  };
}
// Also turns the embedded option groups into has_options / options_blocked.
export function numericProduct(row: ProductRow): Product {
  const { option_groups, ...p } = row;
  const groups = [...(option_groups ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const blocked = groups.find((g) => g.required && !(g.options ?? []).some((o) => o.is_available));
  return { ...p, price: Number(p.price), has_options: groups.length > 0, options_blocked: blocked?.name ?? null };
}

// The product as customers see it: one with a required option group that has nothing
// available counts as unavailable (grey card, "Unavailable"), like place_order() decides.
// Vendor screens use numericProduct, so the vendor's own switch shows as they set it.
export function customerProduct(row: ProductRow): Product {
  const p = numericProduct(row);
  return p.options_blocked ? { ...p, is_available: false } : p;
}

// Store and product ids are UUIDs; anything else is "not found" (and never sent to the API).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

// --- Operating hours (local times in the vendor's time zone) ---

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Day of the week (0 = Sunday) right now in the vendor's time zone.
export function todayIn(timezone: string, now = new Date()): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long" }).format(now);
  const i = DAY_NAMES.indexOf(name);
  return i === -1 ? now.getDay() : i;
}

// "10 AM – 7 PM" or "6 – 10 AM, 4 – 9 PM"; "Closed" when there are no ranges.
export function hoursText(ranges: Hours[]): string {
  if (!ranges.length) return "Closed";
  return [...ranges]
    .sort((a, b) => a.opens.localeCompare(b.opens))
    .map((r) => `${formatTime(r.opens)} – ${formatTime(r.closes)}`)
    .join(", ");
}

// Short summary of how the customer gets the food.
export function fulfillmentText(
  v: Pick<NearbyVendor, "offers_pickup" | "offers_delivery" | "delivery_fee">,
): string {
  const fee = v.delivery_fee > 0 ? formatPrice(v.delivery_fee) : "free";
  if (v.offers_pickup && v.offers_delivery) return `Pickup, or delivery ${fee}`;
  if (v.offers_delivery) return `Delivery only, ${fee}`;
  return "Pickup only";
}
