"use server";

import { requireRole } from "@/lib/auth/require-role";
import { cancelOrderMessage } from "@/lib/orders";
import { checkRating, checkReviewText, reviewMessage } from "@/lib/reviews";
import { markChatReadWith, sendMessageWith, type SendResult } from "@/lib/chat-server";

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

// The customer rates their completed order (Step 11). submit_review() checks that the order
// is theirs and completed, and that it has no review yet; RLS checks it again.
export async function submitReview(
  orderId: number,
  rating: number,
  comment: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase } = await requireRole("customer");
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return { ok: false, message: reviewMessage("ORDER_NOT_FOUND") };
  const problem = checkRating(rating) || checkReviewText(String(comment ?? ""), "comment");
  if (problem) return { ok: false, message: problem };
  const { error } = await supabase.rpc("submit_review", {
    p_order_id: orderId,
    p_rating: rating,
    p_comment: String(comment ?? "").trim() || null,
  });
  if (error) {
    console.error("Sending the review failed:", error.message);
    return { ok: false, message: reviewMessage(error.message) };
  }
  return { ok: true };
}

// Order chat (Step 14): send a message in one of the customer's orders, and mark the
// store's messages read. RLS, the messages trigger and send_message() decide.
export async function sendMessage(orderId: number, body: string): Promise<SendResult> {
  const { supabase } = await requireRole("customer");
  return sendMessageWith(supabase, orderId, body);
}

export async function markChatRead(orderId: number): Promise<{ ok: boolean }> {
  const { supabase } = await requireRole("customer");
  return markChatReadWith(supabase, orderId);
}
