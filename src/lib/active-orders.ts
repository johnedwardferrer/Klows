import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIVE_ORDER_STATUSES } from "@/lib/privacy";

// Step 18: how many unfinished orders the user has (RLS: a customer sees their own orders,
// a vendor their store's), for the "Delete my account" screen. null = couldn't check
// (delete_account() checks again anyway).
export async function countActiveOrders(supabase: SupabaseClient): Promise<number | null> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("status", [...ACTIVE_ORDER_STATUSES]);
  if (error) {
    console.error("Counting active orders failed:", error.message);
    return null;
  }
  return count ?? 0;
}
