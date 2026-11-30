"use server";

import { requireRole } from "@/lib/auth/require-role";
import { toPlaceOrderCode, type PlaceOrderCode } from "@/lib/orders";
import { isUuid } from "@/lib/vendors";

export type PlaceOrderInput = {
  vendorId: string;
  fulfillment: "pickup" | "delivery";
  items: { product_id: string; qty: number }[];
  deliveryAddress: string;
  note: string;
  // When the customer wants it (ISO time), or null for ASAP.
  readyAt: string | null;
};

export type PlaceOrderResult = { ok: true; orderId: number } | { ok: false; code: PlaceOrderCode };

// Places the order through place_order(), which checks everything again in one
// transaction (store open, hours, the chosen time, items, minimum, daily limit) and uses
// database prices.
// Only product ids and quantities are sent; the browser never decides a price.
export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const { supabase } = await requireRole("customer");

  if (!input || typeof input !== "object" || !isUuid(String(input.vendorId))) {
    return { ok: false, code: "VENDOR_NOT_FOUND" };
  }
  if (!Array.isArray(input.items) || input.items.length === 0) return { ok: false, code: "EMPTY_CART" };
  if (input.items.length > 100) return { ok: false, code: "INVALID_ITEMS" };
  const items = input.items.map((i) => ({ product_id: String(i?.product_id ?? ""), qty: Number(i?.qty) }));
  if (items.some((i) => !isUuid(i.product_id))) return { ok: false, code: "INVALID_ITEMS" };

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
  });

  if (error) {
    const code = toPlaceOrderCode(error.message);
    if (code === "UNKNOWN") console.error("place_order failed:", error.message);
    return { ok: false, code };
  }
  return { ok: true, orderId: Number(data) };
}
