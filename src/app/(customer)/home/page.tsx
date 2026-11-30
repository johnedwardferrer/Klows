import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { HomeClient } from "./home-client";

export const metadata: Metadata = { title: "Home · Klows" };

// Customer home. Vendors near the customer's location load in the browser (the location
// lives there: GPS, a pinned spot, or the default).
export default async function CustomerHomePage() {
  const { supabase, userId } = await requireRole("customer");
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();

  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "there";
  return <HomeClient firstName={firstName} />;
}
