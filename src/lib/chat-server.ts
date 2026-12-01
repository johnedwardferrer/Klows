// No Next.js imports, so scripts/test-chat.ts can call these with plain supabase-js clients.
import type { SupabaseClient } from "@supabase/supabase-js";
import { chatMessage, checkMessage, cleanMessage, type ChatMessage } from "./chat.ts";

// Chat writes for both roles (Step 14). The Server Actions in src/app/(customer)/orders/actions.ts
// and src/app/vendor/actions.ts call requireRole() first and pass the user's own client, so
// RLS and the messages trigger decide; send_message() gives clear error codes.

export type SendResult = { ok: true; sent: ChatMessage } | { ok: false; message: string; code?: string };

export async function sendMessageWith(supabase: SupabaseClient, orderId: number, body: string): Promise<SendResult> {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return { ok: false, message: chatMessage("ORDER_NOT_FOUND") };
  const problem = checkMessage(String(body ?? ""));
  if (problem) return { ok: false, message: problem };
  const { data, error } = await supabase.rpc("send_message", { p_order_id: orderId, p_body: cleanMessage(body) });
  if (error) {
    if (!["TOO_FAST", "CHAT_CLOSED", "ORDER_NOT_FOUND"].includes(error.message)) {
      console.error("Sending the message failed:", error.message);
    }
    return { ok: false, message: chatMessage(error.message), code: error.message };
  }
  const m = data as ChatMessage;
  return { ok: true, sent: { ...m, id: Number(m.id), order_id: Number(m.order_id) } };
}

export async function markChatReadWith(supabase: SupabaseClient, orderId: number): Promise<{ ok: boolean }> {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return { ok: false };
  const { error } = await supabase.rpc("mark_chat_read", { p_order_id: orderId });
  if (error) {
    console.error("Marking the chat read failed:", error.message);
    return { ok: false };
  }
  return { ok: true };
}
