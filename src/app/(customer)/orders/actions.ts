"use server";

import { requireRole } from "@/lib/auth/require-role";
import { cancelOrderMessage } from "@/lib/orders";

// The customer cancels their own order. update_order_status() allows this only while the
// order is pending, and records it in the history.
export async function cancelOrder(orderId: number): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase } = await requireRole("customer");
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return { ok: false, message: cancelOrderMessage("ORDER_NOT_FOUND") };
  }
  const { error } = await supabase.rpc("update_order_status", {
    p_order_id: orderId,
    p_new_status: "cancelled",
  });
  if (error) {
    if (error.message !== "INVALID_TRANSITION" && error.message !== "ORDER_NOT_FOUND") {
      console.error("Cancelling the order failed:", error.message);
    }
    return { ok: false, message: cancelOrderMessage(error.message) };
  }
  return { ok: true };
}
