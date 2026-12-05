import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = { title: "Checkout · Klows" };

// Checkout of ONE store's food (?store=<vendor id>; the cart can hold several stores, each
// its own order): pickup or delivery, cash, optional note, then place_order().
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ store?: string | string[] }> }) {
  const { store } = await searchParams;
  const { supabase, userId } = await requireRole("customer");
  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, phone, address")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("Loading profile for checkout failed:", error.message);
  return (
    <CheckoutClient
      storeId={typeof store === "string" ? store : null}
      profile={data ?? { full_name: null, phone: null, address: null }}
    />
  );
}
