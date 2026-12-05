import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" imports and no Next.js imports, so scripts/test-safety.ts can call this directly.
import { isTimeoutError } from "./timeout.ts";
import { BLOCK_DONE, UNBLOCK_DONE, blockMessage, parseBlockedCustomers, type BlockedCustomer } from "./blocks.ts";

export type BlockResult = { ok: true; message: string; blockId?: number } | { ok: false; message: string };

const KNOWN = ["ALREADY_BLOCKED", "BLOCK_NOT_FOUND", "CUSTOMER_DELETED", "ORDER_NOT_FOUND", "ACCOUNT_SUSPENDED"];

function failed(what: string, message: string): BlockResult {
  if (isTimeoutError(message) || /fetch failed/i.test(message)) return { ok: false, message: blockMessage("NETWORK") };
  if (!KNOWN.includes(message)) console.error(`${what} failed:`, message);
  return { ok: false, message: blockMessage(message) };
}

// With the vendor's own session (the Server Action calls requireRole('vendor') first);
// block_customer() takes the customer from the order, never from the browser.
export async function blockCustomerWith(supabase: SupabaseClient, orderId: unknown): Promise<BlockResult> {
  if (typeof orderId !== "number" || !Number.isSafeInteger(orderId) || orderId < 1) {
    return { ok: false, message: blockMessage("ORDER_NOT_FOUND") };
  }
  const { data, error } = await supabase.rpc("block_customer", { p_order_id: orderId });
  if (error) return failed("Blocking the customer", error.message);
  return { ok: true, message: BLOCK_DONE, blockId: Number(data) };
}

export async function unblockCustomerWith(supabase: SupabaseClient, blockId: unknown): Promise<BlockResult> {
  if (typeof blockId !== "number" || !Number.isSafeInteger(blockId) || blockId < 1) {
    return { ok: false, message: blockMessage("BLOCK_NOT_FOUND") };
  }
  const { error } = await supabase.rpc("unblock_customer", { p_block_id: blockId });
  if (error) return failed("Unblocking the customer", error.message);
  return { ok: true, message: UNBLOCK_DONE };
}

// The vendor's blocked customers, newest first. Throws on a failed request (the page shows
// an error instead of an empty list).
export async function loadBlockedCustomers(supabase: SupabaseClient): Promise<BlockedCustomer[]> {
  const { data, error } = await supabase.rpc("my_blocked_customers");
  if (error) throw new Error(error.message);
  return parseBlockedCustomers(data);
}

// The block id when this order's customer is blocked by the caller's store, else null.
export async function loadOrderBlock(supabase: SupabaseClient, orderId: number): Promise<number | null> {
  const { data, error } = await supabase.rpc("order_customer_block", { p_order_id: orderId });
  if (error) throw new Error(error.message);
  return data == null ? null : Number(data);
}
