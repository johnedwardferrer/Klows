import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { averageRating } from "@/lib/reviews";
import { Dashboard, type ReviewStats } from "./dashboard";
import { getMyStore } from "./my-store";

export const metadata: Metadata = { title: "Dashboard · Klows" };

// Vendor dashboard: open switch, today's numbers, reviews, and new / active / completed orders.
export default async function VendorDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireRole("vendor");
  const welcome = (await searchParams).welcome === "1"; // just set up the store (Step 13)

  // Step 11: the Reviews card (average, count, how many need a reply). If this fails the
  // card still links to the Reviews screen, just without numbers.
  let stats: ReviewStats | null = null;
  try {
    const store = await getMyStore(supabase);
    if (store) {
      const { data, error } = await supabase.from("reviews").select("rating, replied_at").eq("vendor_id", store.id);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as { rating: number; replied_at: string | null }[];
      stats = {
        rating_avg: averageRating(rows.map((r) => Number(r.rating))),
        rating_count: rows.length,
        need_reply: rows.filter((r) => !r.replied_at).length,
      };
    }
  } catch (err) {
    console.error("Loading the review numbers failed:", err);
  }

  return <Dashboard reviews={stats} welcome={welcome} />;
}
