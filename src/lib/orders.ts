import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" so scripts/test-orders.ts can import this file directly with Node.
import { formatPrice } from "./format.ts";
import { chooseText } from "./product-options.ts";
import { loadOrderReviews, type Review } from "./reviews.ts";

// Orders as the customer sees them: shapes from customer_orders(), status labels, the
// timeline, and plain messages for place_order() / update_order_status() error codes.

export type OrderStatus =
  | "pending"
  | "accepted"
  | "preparing"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "completed"
  | "declined"
  | "cancelled";

export type Fulfillment = "pickup" | "delivery";

// A chosen option, copied into the order at order time (Step 10b).
export type OrderItemOption = { group: string; name: string; extra_price: number };

// price = the unit price (base price + option extras).
export type OrderItem = {
  product_id: string | null;
  name: string;
  price: number;
  qty: number;
  options: OrderItemOption[];
};

export type HistoryEntry = {
  status: OrderStatus;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
};

export type CustomerOrder = {
  id: number;
  vendor_id: string;
  vendor_name: string;
  vendor_phone: string | null;
  pickup_address: string | null; // null until the vendor accepts
  status: OrderStatus;
  fulfillment: Fulfillment;
  delivery_address: string | null;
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
  items: OrderItem[];
  timezone: string; // the vendor's, for showing times
  review: Review | null; // Step 11: the customer's review of this order, if any
};

export type TrackedOrder = CustomerOrder & { history: HistoryEntry[] };

export const ENDED: OrderStatus[] = ["completed", "declined", "cancelled"];

export function isActive(status: OrderStatus): boolean {
  return !ENDED.includes(status);
}

// Short label for pills and lists.
export const STATUS_TEXT: Record<OrderStatus, string> = {
  pending: "Waiting for vendor",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "On the way",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

// Pill tone per status. Red is for errors only, so declined/cancelled are neutral.
export const STATUS_TONE: Record<OrderStatus, "open" | "busy" | "neutral"> = {
  pending: "busy",
  accepted: "open",
  preparing: "open",
  ready_for_pickup: "open",
  out_for_delivery: "open",
  completed: "neutral",
  declined: "neutral",
  cancelled: "neutral",
};

// The normal path of an order, depending on pickup or delivery.
export function orderSteps(fulfillment: Fulfillment): OrderStatus[] {
  return [
    "pending",
    "accepted",
    "preparing",
    fulfillment === "pickup" ? "ready_for_pickup" : "out_for_delivery",
    "completed",
  ];
}

export const STEP_TEXT: Record<OrderStatus, string> = {
  pending: "Order placed",
  accepted: "Accepted by the vendor",
  preparing: "Preparing your order",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "On the way to you",
  completed: "Completed",
  declined: "Declined by the vendor",
  cancelled: "Cancelled",
};

export type TimelineStep = {
  status: OrderStatus;
  label: string;
  state: "done" | "now" | "todo" | "ended";
  at: string | null;
  reason: string | null;
};

// Steps for the order timeline. A declined or cancelled order shows the steps it reached,
// then the step that ended it (with the reason).
export function timeline(order: TrackedOrder, viewerId: string | null): TimelineStep[] {
  const firstAt = (s: OrderStatus) => order.history.find((h) => h.status === s) ?? null;
  const steps = orderSteps(order.fulfillment);

  if (order.status === "declined" || order.status === "cancelled") {
    const reached = steps
      .filter((s) => firstAt(s))
      .map((s): TimelineStep => ({ status: s, label: STEP_TEXT[s], state: "done", at: firstAt(s)!.created_at, reason: null }));
    const end = firstAt(order.status);
    const byMe = !!end && !!viewerId && end.changed_by === viewerId;
    const label =
      order.status === "declined"
        ? STEP_TEXT.declined
        : byMe
          ? "Cancelled by you"
          : "Cancelled by the vendor";
    return [...reached, { status: order.status, label, state: "ended", at: end?.created_at ?? null, reason: end?.reason ?? null }];
  }

  const now = steps.indexOf(order.status);
  return steps.map((s, i): TimelineStep => {
    const state = order.status === "completed" || i < now ? "done" : i === now ? "now" : "todo";
    return { status: s, label: STEP_TEXT[s], state, at: firstAt(s)?.created_at ?? null, reason: null };
  });
}

// Big line at the top of the tracking page, and the line under it.
export function orderHeadline(order: TrackedOrder, viewerId: string | null): { title: string; text: string } {
  const cash = `Pay ${formatPrice(order.total)} in cash`;
  const end = order.history.find((h) => h.status === order.status);
  const reason = end?.reason ? ` Reason: ${end.reason}.` : "";
  switch (order.status) {
    case "pending":
      return {
        title: "Waiting for the vendor to accept",
        text: "You'll see the update here as soon as they answer. You can cancel while you wait.",
      };
    case "accepted":
      return { title: "The vendor accepted your order", text: "They'll start preparing it soon." };
    case "preparing":
      return { title: "Your order is being prepared", text: order.fulfillment === "pickup" ? "We'll tell you when it's ready for pickup." : "We'll tell you when it's on the way." };
    case "ready_for_pickup":
      return { title: "Ready for pickup", text: `${cash} when you pick it up.` };
    case "out_for_delivery":
      return { title: "Your order is on the way", text: `${cash} when it arrives.` };
    case "completed":
      return { title: "Order completed", text: "Thank you for ordering on Klows!" };
    case "declined":
      return { title: "The vendor declined this order", text: `You weren't charged.${reason}` };
    case "cancelled":
      return {
        title: end?.changed_by && end.changed_by === viewerId ? "You cancelled this order" : "The vendor cancelled this order",
        text: `You weren't charged.${reason}`,
      };
  }
}

export function paymentText(fulfillment: Fulfillment): string {
  return fulfillment === "pickup" ? "Cash on pickup" : "Cash on delivery";
}

// "2× Adobo rice, 1× Iced coffee (Large, Extra shot)"
export function itemSummary(items: OrderItem[]): string {
  return items
    .map((i) => `${i.qty}× ${i.name}${i.options?.length ? ` (${i.options.map((o) => o.name).join(", ")})` : ""}`)
    .join(", ");
}

// Items from vendor_orders() / customer_orders(): numbers made numbers, options always a list.
export function numericItems(items: OrderItem[] | null | undefined): OrderItem[] {
  return (items ?? []).map((i) => ({
    ...i,
    price: Number(i.price),
    qty: Number(i.qty),
    options: (i.options ?? []).map((o) => ({ ...o, extra_price: Number(o.extra_price) })),
  }));
}

// --- Error messages ---

// Step 20: how many orders a customer may have waiting for a store to accept (pending) at
// the same time, at any stores. place_order() decides (TOO_MANY_PENDING); keep both at 2.
export const MAX_PENDING_ORDERS = 2;

export const PLACE_ORDER_CODES = [
  "NOT_CUSTOMER",
  "ACCOUNT_SUSPENDED",
  "VENDOR_NOT_FOUND",
  "STORE_SUSPENDED",
  "STORE_CLOSED",
  "OUTSIDE_HOURS",
  "INVALID_FULFILLMENT",
  "PICKUP_NOT_OFFERED",
  "DELIVERY_NOT_OFFERED",
  "ADDRESS_REQUIRED",
  "LOCATION_REQUIRED",
  "OUTSIDE_DELIVERY_AREA",
  "READY_TOO_SOON",
  "READY_OUTSIDE_HOURS",
  "EMPTY_CART",
  "INVALID_ITEMS",
  "INVALID_QTY",
  "PRODUCT_NOT_FOUND",
  "PRODUCT_UNAVAILABLE",
  "OPTION_NOT_FOUND",
  "OPTION_UNAVAILABLE",
  "OPTION_REQUIRED",
  "TOO_MANY_OPTIONS",
  "BELOW_MIN_ORDER",
  "FULLY_BOOKED",
  "BLOCKED_BY_STORE",
  "TOO_MANY_PENDING",
] as const;
export type PlaceOrderCode = (typeof PLACE_ORDER_CODES)[number] | "NETWORK" | "UNKNOWN";

export function toPlaceOrderCode(message: string | undefined): PlaceOrderCode {
  return (PLACE_ORDER_CODES as readonly string[]).includes(message ?? "")
    ? (message as PlaceOrderCode)
    : "UNKNOWN";
}

// What place_order() puts in error.details for the option codes: {"product", "group", "max"}.
export type OptionErrorDetail = { product?: string; group?: string; max?: number };

export function parseOptionDetail(details: string | null | undefined): OptionErrorDetail | undefined {
  if (!details) return undefined;
  try {
    const d = JSON.parse(details) as Record<string, unknown>;
    return {
      product: typeof d.product === "string" ? d.product : undefined,
      group: typeof d.group === "string" ? d.group : undefined,
      max: typeof d.max === "number" ? d.max : undefined,
    };
  } catch {
    return undefined;
  }
}

// One clear message per place_order() error code. `when` is the chosen time as shown to
// the customer ("3:00 PM"), or null for ASAP. `option` comes from parseOptionDetail().
export function placeOrderMessage(
  code: PlaceOrderCode,
  ctx: { vendorName: string; minOrder: number; subtotal: number; when?: string | null; option?: OptionErrorDetail },
): string {
  const v = ctx.vendorName || "This store";
  const food = ctx.option?.product || "an item in your cart";
  const group = ctx.option?.group;
  switch (code) {
    case "OPTION_REQUIRED":
      return group
        ? `${chooseText(group)} for ${food}. Remove it from your cart and add it again with your choice.`
        : `Choose the options for ${food}. Remove it from your cart and add it again.`;
    case "OPTION_UNAVAILABLE":
      return group
        ? `The ${group.toLowerCase()} you picked for ${food} isn't available right now. Remove it from your cart and pick another.`
        : `An option you picked for ${food} isn't available right now. Remove it from your cart and pick another.`;
    case "TOO_MANY_OPTIONS":
      return group && ctx.option?.max
        ? `For ${food}, choose up to ${ctx.option.max} in "${group}". Remove it from your cart and add it again.`
        : `Too many options were picked for ${food}. Remove it from your cart and add it again.`;
    case "OPTION_NOT_FOUND":
      return `The options for ${food} have changed. Remove it from your cart and add it again.`;
    case "READY_TOO_SOON":
      return ctx.when
        ? `${v} can't have your order ready by ${ctx.when}: it needs more time to prepare. Pick a later time or ASAP.`
        : `${v} needs more time to prepare your order. Pick a later time.`;
    case "READY_OUTSIDE_HOURS":
      return ctx.when
        ? `${v} isn't open at ${ctx.when}. Pick a time inside its opening hours, or ASAP.`
        : `${v} closes before your order would be ready. Pick another store, or order when it opens again.`;
    case "STORE_CLOSED":
      return `${v} is closed right now and isn't taking orders. Try again when it opens.`;
    case "OUTSIDE_HOURS":
      // Step 21: only ASAP orders get this now (a time later today can be a pre-order).
      return `${v} is outside its opening hours right now. Pick a time later today to pre-order, or check the store's hours.`;
    case "FULLY_BOOKED":
      return `${v} is full for today: it has reached its order limit. Try again tomorrow.`;
    case "PRODUCT_UNAVAILABLE":
      return "Some food in your cart isn't available anymore. Remove it and try again.";
    case "PRODUCT_NOT_FOUND":
      return "Some food in your cart is no longer on the menu. Remove it and try again.";
    case "BELOW_MIN_ORDER": {
      const short = Math.max(0, ctx.minOrder - ctx.subtotal);
      return `${v}'s minimum order is ${formatPrice(ctx.minOrder)}.${short > 0 ? ` Add ${formatPrice(short)} more to order.` : ""}`;
    }
    case "VENDOR_NOT_FOUND":
      return "This store is no longer on Klows. Clear your cart to order from another store.";
    case "STORE_SUSPENDED":
      return "This store is no longer available on Klows. Clear your cart to order from another store.";
    case "ACCOUNT_SUSPENDED":
      return "Your account is suspended, so you can't place orders.";
    case "BLOCKED_BY_STORE":
      return `${v} isn't taking orders from you. You can still order from other stores.`;
    case "TOO_MANY_PENDING":
      return `You already have ${MAX_PENDING_ORDERS} orders waiting for a store to accept. Wait until a store answers, or cancel one, then try again.`;
    case "ADDRESS_REQUIRED":
      return "Enter the address where the vendor should deliver your order.";
    case "DELIVERY_NOT_OFFERED":
      return `${v} doesn't deliver. Choose pickup instead.`;
    case "LOCATION_REQUIRED":
      return "Set your delivery spot with your GPS or a pin on the map, so the vendor knows where to bring your order.";
    case "OUTSIDE_DELIVERY_AREA":
      return `${v} doesn't deliver to your location. Choose pickup, or set another delivery spot.`;
    case "PICKUP_NOT_OFFERED":
      return `${v} doesn't offer pickup. Choose delivery instead.`;
    case "INVALID_FULFILLMENT":
      return "Choose pickup or delivery.";
    case "EMPTY_CART":
      return "Your cart is empty. Add some food first.";
    case "INVALID_QTY":
      return "Each item must have a quantity from 1 to 99.";
    case "INVALID_ITEMS":
      return "Something in your cart doesn't look right. Clear your cart and add the food again.";
    case "NOT_CUSTOMER":
      return "Only customer accounts can place orders.";
    case "NETWORK":
      return "We couldn't reach Klows. Check your connection and try again. Your order was not placed.";
    case "UNKNOWN":
      return "Something went wrong and your order was not placed. Please try again.";
  }
}

export function minOrderMessage(vendorName: string, minOrder: number, shortBy: number): string {
  return `${vendorName}'s minimum order is ${formatPrice(minOrder)}. Add ${formatPrice(shortBy)} more to order.`;
}

export function cancelOrderMessage(code: string | undefined): string {
  if (code === "INVALID_TRANSITION") {
    return "The vendor has already answered this order, so it can't be cancelled here. Contact the vendor if you need to change it.";
  }
  if (code === "ORDER_NOT_FOUND") return "We couldn't find this order.";
  return "We couldn't cancel the order. Check your connection and try again.";
}

// --- Loading (works with the server client and the browser client) ---

type OrderRow = Omit<CustomerOrder, "timezone" | "review">;

function numericOrder(row: OrderRow, timezone: string, review: Review | null): CustomerOrder {
  return {
    ...row,
    id: Number(row.id),
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    total: Number(row.total),
    items: numericItems(row.items),
    timezone,
    review,
  };
}

// Only completed orders can have a review.
const completedIds = (rows: OrderRow[]) => rows.filter((r) => r.status === "completed").map((r) => Number(r.id));

async function timezones(supabase: SupabaseClient, vendorIds: string[]): Promise<Map<string, string>> {
  if (!vendorIds.length) return new Map();
  // vendors.timezone is a public column (never select('*') on vendors).
  const { data, error } = await supabase.from("vendors").select("id, timezone").in("id", vendorIds);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((v) => [v.id as string, v.timezone as string]));
}

// All of the customer's orders, newest first.
export async function loadMyOrders(supabase: SupabaseClient): Promise<CustomerOrder[]> {
  const { data, error } = await supabase.rpc("customer_orders");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as OrderRow[];
  const [tz, reviews] = await Promise.all([
    timezones(supabase, [...new Set(rows.map((r) => r.vendor_id))]),
    loadOrderReviews(supabase, completedIds(rows)),
  ]);
  return rows.map((r) => numericOrder(r, tz.get(r.vendor_id) ?? "UTC", reviews.get(Number(r.id)) ?? null));
}

// One order with its status history, or null when it isn't the customer's.
export async function loadMyOrder(supabase: SupabaseClient, orderId: number): Promise<TrackedOrder | null> {
  const [orderRes, historyRes] = await Promise.all([
    supabase.rpc("customer_orders", { p_order_id: orderId }),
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
  const [tz, reviews] = await Promise.all([
    timezones(supabase, [row.vendor_id]),
    loadOrderReviews(supabase, completedIds([row])),
  ]);
  return {
    ...numericOrder(row, tz.get(row.vendor_id) ?? "UTC", reviews.get(Number(row.id)) ?? null),
    history: (historyRes.data ?? []) as HistoryEntry[],
  };
}

// Order numbers are positive whole numbers; anything else is "not found".
export function parseOrderId(value: string): number | null {
  if (!/^\d{1,15}$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
}
