// Favorites (Step 16): a customer saves stores with the heart button. Rules (pure) and the
// database calls. Only the customer reads, adds and removes their own rows (RLS on
// `favorites`); nobody else, the store's owner included, can read them, and no count of
// favorites is ever loaded or shown.

import type { SupabaseClient } from "@supabase/supabase-js";
import { canOrder, numericVendor, type NearbyVendor } from "./vendors.ts";

// The caller's favorite store ids, newest first.
export async function loadFavoriteIds(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase
    .from("favorites")
    .select("vendor_id, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => String(r.vendor_id));
}

// Saves or removes one favorite. Only vendor_id is sent: customer_id is always the caller
// (column default + RLS). Saving one that is already saved counts as done.
// Returns an error message, or null when it worked. supabase-js returns a dropped request
// as { error } (it doesn't throw), so the result is always checked.
export async function setFavoriteWith(
  supabase: SupabaseClient,
  vendorId: string,
  on: boolean,
): Promise<string | null> {
  if (on) {
    const { error } = await supabase.from("favorites").insert({ vendor_id: vendorId });
    if (error && error.code !== "23505") return error.message;
    return null;
  }
  const { error } = await supabase.from("favorites").delete().eq("vendor_id", vendorId);
  return error ? error.message : null;
}

// The caller's favorite stores at any distance, newest first (Account > Favorites).
export async function loadFavoriteStores(
  supabase: SupabaseClient,
  lat: number,
  lng: number,
): Promise<NearbyVendor[]> {
  const { data, error } = await supabase.rpc("my_favorites", { lat, lng });
  if (error) throw new Error(error.message);
  return ((data ?? []) as NearbyVendor[]).map(numericVendor);
}

// Adds or removes one id (newest first) without changing the others' order.
export function toggleId(ids: readonly string[], id: string, on: boolean): string[] {
  const rest = ids.filter((x) => x !== id);
  return on ? [id, ...rest] : rest;
}

// Home's "Your favorites": favorite stores among the nearby ones (in range, like every
// Home list), stores you can order from now first, then newest favorite first.
export function favoriteNearby(vendors: NearbyVendor[], ids: readonly string[]): NearbyVendor[] {
  const order = new Map(ids.map((id, i) => [id, i]));
  return vendors
    .filter((v) => order.has(v.id))
    .sort(
      (a, b) =>
        Number(canOrder(b)) - Number(canOrder(a)) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
}
