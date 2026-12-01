import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import type { PastItem } from "@/lib/recommendations";
import { HomeClient } from "./home-client";

export const metadata: Metadata = { title: "Home · Klows" };

// Customer home. Vendors near the customer's location load in the browser (the location
// lives there: GPS, a pinned spot, or the default). "Order again" (Step 12) doesn't depend
// on the location, so the customer's own past food is loaded here.
export default async function CustomerHomePage() {
  const { supabase, userId } = await requireRole("customer");
  const [{ data: profile }, pastRes] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    supabase.rpc("order_again"),
  ]);
  // Optional: if it fails, Home just has no "Order again" section.
  if (pastRes.error) console.error("Loading order again failed:", pastRes.error.message);
  const pastItems = pastRes.error ? [] : ((pastRes.data ?? []) as PastItem[]);

  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "there";
  return <HomeClient firstName={firstName} pastItems={pastItems} />;
}
