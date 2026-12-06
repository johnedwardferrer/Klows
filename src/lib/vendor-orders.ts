import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" so scripts/test-vendor.ts can import this file directly with Node.
import { numericItems, type Fulfillment, type HistoryEntry, type OrderItem, type OrderStatus } from "./orders.ts";
import { loadOrderReviews, type Review } from "./reviews.ts";

// Orders as the vendor sees them: shapes from vendor_orders(), the next button for each
// status, the dashboard groups and counts, and messages for update_order_status() errors.
// The database decides every rule (update_order_status()); this only picks what to show.

export type VendorOrder = {
  id: number;
  vendor_id: string;
  status: OrderStatus;
  fulfillment: Fulfillment;
  subtotal: number;
  delivery_fee: number;
  total: number;
  payment_method: string;
  note: string | null;
  created_at: string;
  updated_at: string;
  ended_at: string | null; // Step 14: when it became completed, declined or cancelled
  requested_at: string | null; // when the customer wants it; null = ASAP
  // Step 21: placed while the store was outside its hours (a pre-order for later today).
  preorder?: boolean;
  customer_name: string;
  customer_phone: string | null; // null until the vendor accepts
  delivery_address: string | null; // null until the vendor accepts
  items: OrderItem[];
  // Step 16: the customer's delivery spot and its distance from the store (rounded to
  // 100 m); null until the vendor accepts, and for pickup orders.
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_distance_m?: number | null;
};

// review (Step 11): the customer's review of this order (completed orders only), if any.
export type VendorOrderDetail = VendorOrder & { history: HistoryEntry[]; review: Review | null };

// The vendor's own store, from get_my_vendor().
export type MyStore = {
  id: string;
  owner_id: string;
  name: string;
  vendor_type: string | null;
  tagline: string | null;
  description: string | null;
  area: string | null;
  city: string | null;
  region: string | null;
  country_code: string;
  timezone: string;
  lat: number;
  lng: number;
  pickup_address: string | null;
  contact_phone: string | null;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  min_order: number;
  prep_minutes: number;
  is_open: boolean;
  daily_capacity: number;
  open_now: boolean;
  orders_today: number; // Klows orders + sales outside Klows today (what counts toward the limit)
  outside_today: number; // sales outside Klows today ("Sold outside Klows" counter)
  delivery_radius_km: number; // Step 16: "I deliver within X km"
  suspended: boolean; // Step 17: suspended by Klows (customers can't see or order from it)
};

// --- Statuses and buttons ---

export const VENDOR_STATUS_TEXT: Record<OrderStatus, string> = {
  pending: "New",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

// Headline on the order page.
export const VENDOR_STATUS_TITLE: Record<OrderStatus, string> = {
  pending: "New order: accept or decline",
  accepted: "Accepted. Start preparing when you're ready",
  preparing: "Preparing",
  ready_for_pickup: "Ready, waiting for the customer",
  out_for_delivery: "Out for delivery",
  completed: "Completed",
  declined: "You declined this order",
  cancelled: "Cancelled",
};

// Decline and cancel reasons. Must match update_order_status().
export const REASONS = ["No capacity left", "Closed", "Too far", "Not enough time"] as const;
export type Reason = (typeof REASONS)[number];

export type NextAction = { status: OrderStatus; label: string };

// The main forward button for an order, or null when there is none.
export function nextAction(order: Pick<VendorOrder, "status" | "fulfillment">): NextAction | null {
  switch (order.status) {
    case "pending":
      return { status: "accepted", label: "Accept order" };
    case "accepted":
      return { status: "preparing", label: "Start preparing" };
    case "preparing":
      return order.fulfillment === "pickup"
        ? { status: "ready_for_pickup", label: "Ready for pickup" }
        : { status: "out_for_delivery", label: "Out for delivery" };
    case "ready_for_pickup":
    case "out_for_delivery":
      return { status: "completed", label: "Mark as completed" };
    default:
      return null;
  }
}

export function canDecline(status: OrderStatus): boolean {
  return status === "pending";
}

export function canCancel(status: OrderStatus): boolean {
  return status === "accepted" || status === "preparing";
}

// --- Groups and counts ---

export type OrderGroup = "new" | "active" | "done" | "closed";

export const GROUPS: OrderGroup[] = ["new", "active", "done", "closed"];

export const GROUP_TEXT: Record<OrderGroup, string> = {
  new: "New",
  active: "Active",
  done: "Completed",
  closed: "Declined or cancelled",
};

export function groupOf(status: OrderStatus): OrderGroup {
  if (status === "pending") return "new";
  if (status === "completed") return "done";
  if (status === "declined" || status === "cancelled") return "closed";
  return "active";
}

export function parseGroup(value: string | undefined | null): OrderGroup {
  return GROUPS.includes(value as OrderGroup) ? (value as OrderGroup) : "new";
}

// Orders in a group, keeping the given order (newest first from vendor_orders()).
// New and active orders show oldest first, so the one waiting longest is on top.
export function ordersIn<T extends Pick<VendorOrder, "status" | "created_at">>(orders: T[], group: OrderGroup): T[] {
  const list = orders.filter((o) => groupOf(o.status) === group);
  return group === "new" || group === "active"
    ? [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))
    : list;
}

// "2026-11-30" for a moment, as a calendar day in the store's time zone.
export function dayKey(iso: string | Date, timeZone: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// Orders completed today (store's time zone). Completing an order sets updated_at.
export function completedToday<T extends Pick<VendorOrder, "status" | "updated_at">>(
  orders: T[],
  timeZone: string,
  now = new Date(),
): T[] {
  const today = dayKey(now, timeZone);
  return orders.filter((o) => o.status === "completed" && dayKey(o.updated_at, timeZone) === today);
}

// Sales today = totals of the orders completed today (cash collected).
export function salesToday(orders: Pick<VendorOrder, "status" | "updated_at" | "total">[], timeZone: string, now = new Date()): number {
  // Add in centavos so ₱0.10 + ₱0.20 is exactly ₱0.30.
  return completedToday(orders, timeZone, now).reduce((sum, o) => sum + Math.round(o.total * 100), 0) / 100;
}

export type DashboardCounts = { new: number; active: number; completedToday: number; sales: number };

export function dashboardCounts(orders: VendorOrder[], timeZone: string, now = new Date()): DashboardCounts {
  return {
    new: ordersIn(orders, "new").length,
    active: ordersIn(orders, "active").length,
    completedToday: completedToday(orders, timeZone, now).length,
    sales: salesToday(orders, timeZone, now),
  };
}

// Ids of new orders that weren't in `known` (for the "New order" toast).
export function newPendingIds(orders: Pick<VendorOrder, "id" | "status">[], known: Set<number>): number[] {
  return orders.filter((o) => o.status === "pending" && !known.has(o.id)).map((o) => o.id);
}

// "Cancelled by the customer" / "Declined by you" for the status history.
export function historyLabel(h: Pick<HistoryEntry, "status" | "changed_by">, vendorUserId: string): string {
  const who = h.changed_by === vendorUserId ? "you" : "the customer";
  if (h.status === "pending") return "Order placed by the customer";
  return `${VENDOR_STATUS_TEXT[h.status]} by ${who}`;
}

// --- Error messages ---

export function statusUpdateMessage(code: string | undefined): string {
  switch (code) {
    case "INVALID_TRANSITION":
      return "This order changed in the meantime (for example, the customer cancelled it). We've refreshed it so you can see where it is now.";
    case "REASON_REQUIRED":
      return "Pick a reason first.";
    case "INVALID_REASON":
      return "Pick one of the reasons in the list.";
    case "ORDER_NOT_FOUND":
      return "We couldn't find this order.";
    default:
      return "We couldn't update the order. Check your connection and try again.";
  }
}

// --- Loading (works with the server client and the browser client) ---

type OrderRow = VendorOrder;

function numericOrder(row: OrderRow): VendorOrder {
  return {
    ...row,
    id: Number(row.id),
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    total: Number(row.total),
    items: numericItems(row.items),
  };
}

// All of the vendor's orders, newest first.
export async function loadVendorOrders(supabase: SupabaseClient): Promise<VendorOrder[]> {
  const { data, error } = await supabase.rpc("vendor_orders");
  if (error) throw new Error(error.message);
  return ((data ?? []) as OrderRow[]).map(numericOrder);
}

// One order with its status history, or null when it isn't this vendor's.
export async function loadVendorOrder(supabase: SupabaseClient, orderId: number): Promise<VendorOrderDetail | null> {
  const [orderRes, historyRes] = await Promise.all([
    supabase.rpc("vendor_orders", { p_order_id: orderId }),
    supabase
      .from("order_status_history")
      .select("status, reason, changed_by, created_at")
      .eq("order_id", orderId)
      .order("id"),
  ]);
  if (orderRes.error) throw new Error(orderRes.error.message);
  if (historyRes.error) throw new Error(historyRes.error.message);
  const row = ((orderRes.data ?? []) as OrderRow[])[0];
  if (!row) return null;
  const reviews = row.status === "completed" ? await loadOrderReviews(supabase, [orderId]) : new Map<number, Review>();
  return { ...numericOrder(row), history: (historyRes.data ?? []) as HistoryEntry[], review: reviews.get(orderId) ?? null };
}

// The vendor's own store, or null when this account has no store yet.
export async function loadMyStore(supabase: SupabaseClient): Promise<MyStore | null> {
  const { data, error } = await supabase.rpc("get_my_vendor");
  if (error) throw new Error(error.message);
  const row = ((data ?? []) as MyStore[])[0];
  if (!row) return null;
  return {
    ...row,
    delivery_fee: Number(row.delivery_fee),
    min_order: Number(row.min_order),
    lat: Number(row.lat),
    lng: Number(row.lng),
    orders_today: Number(row.orders_today),
    outside_today: Number(row.outside_today ?? 0),
    delivery_radius_km: Number(row.delivery_radius_km ?? 3),
    suspended: row.suspended === true,
  };
}
