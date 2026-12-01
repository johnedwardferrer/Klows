"use server";

import { requireRole } from "@/lib/auth/require-role";
import { parseOptionDetail, toPlaceOrderCode, type OptionErrorDetail, type PlaceOrderCode } from "@/lib/orders";
import { isUuid } from "@/lib/vendors";

export type PlaceOrderInput = {
  vendorId: string;
  fulfillment: "pickup" | "delivery";
  // options = the chosen option ids (Step 10b); never prices.
  items: { product_id: string; qty: number; options?: string[] }[];
  deliveryAddress: string;
  note: string;
  // When the customer wants it (ISO time), or null for ASAP.
  readyAt: string | null;
  // Step 16: the delivery spot (the customer's chosen location). Delivery needs GPS or a
  // pin; place_order() refuses the default location (LOCATION_REQUIRED) and checks the
  // store's delivery area (OUTSIDE_DELIVERY_AREA). Not sent for pickup.
  deliverySpot?: { lat: number; lng: number; source: string } | null;
};

export type PlaceOrderResult =
  | { ok: true; orderId: number }
  | { ok: false; code: PlaceOrderCode; option?: OptionErrorDetail };

// Places the order through place_order(), which checks everything again in one
// transaction (store open, hours, the chosen time, items, minimum, daily limit) and uses
// database prices.
// Only product ids, quantities and option ids are sent; the browser never decides a price.
export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const { supabase } = await requireRole("customer");

  if (!input || typeof input !== "object" || !isUuid(String(input.vendorId))) {
    return { ok: false, code: "VENDOR_NOT_FOUND" };
  }
  if (!Array.isArray(input.items) || input.items.length === 0) return { ok: false, code: "EMPTY_CART" };
  if (input.items.length > 100) return { ok: false, code: "INVALID_ITEMS" };
  const items = input.items.map((i) => ({
    product_id: String(i?.product_id ?? ""),
    qty: Number(i?.qty),
    options: Array.isArray(i?.options) ? i.options.map((o) => String(o)) : [],
  }));
  if (items.some((i) => !isUuid(i.product_id) || i.options.length > 50 || i.options.some((o) => !isUuid(o)))) {
    return { ok: false, code: "INVALID_ITEMS" };
  }

  if (input.fulfillment !== "pickup" && input.fulfillment !== "delivery") {
    return { ok: false, code: "INVALID_FULFILLMENT" };
  }
  const delivery = input.fulfillment === "delivery";
  const readyMs = input.readyAt == null ? null : Date.parse(String(input.readyAt));
  if (readyMs !== null && Number.isNaN(readyMs)) return { ok: false, code: "READY_OUTSIDE_HOURS" };
  const { data, error } = await supabase.rpc("place_order", {
    p_vendor_id: input.vendorId,
    p_fulfillment: input.fulfillment,
    p_items: items,
    p_delivery_address: delivery ? String(input.deliveryAddress ?? "").slice(0, 500) : null,
    p_note: String(input.note ?? "").slice(0, 500) || null,
    p_ready_at: readyMs === null ? null : new Date(readyMs).toISOString(),
    ...(delivery ? spotParams(input.deliverySpot) : {}),
  });

  if (error) {
    const code = toPlaceOrderCode(error.message);
    if (code === "UNKNOWN") console.error("place_order failed:", error.message);
    return { ok: false, code, option: parseOptionDetail(error.details) };
  }
  return { ok: true, orderId: Number(data) };
}

// Only numbers and the source label go to the database; place_order() decides.
function spotParams(spot: PlaceOrderInput["deliverySpot"]) {
  const lat = Number(spot?.lat);
  const lng = Number(spot?.lng);
  return {
    p_delivery_lat: Number.isFinite(lat) ? lat : null,
    p_delivery_lng: Number.isFinite(lng) ? lng : null,
    p_delivery_source: typeof spot?.source === "string" ? spot.source.slice(0, 10) : null,
  };
}
