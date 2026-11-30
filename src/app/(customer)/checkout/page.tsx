import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = { title: "Checkout · Klows" };

// Checkout: pickup or delivery, cash, optional note, then place_order().
export default async function CheckoutPage() {
  const { supabase, userId } = await requireRole("customer");
  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, phone, address")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("Loading profile for checkout failed:", error.message);
  return <CheckoutClient profile={data ?? { full_name: null, phone: null, address: null }} />;
}
