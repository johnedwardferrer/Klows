import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { loadStoreReviews, type Review } from "@/lib/reviews";
import type { MyStore } from "@/lib/vendor-orders";
import { getMyStore } from "../my-store";
import { ReviewsBoard } from "./reviews-board";

export const metadata: Metadata = { title: "Reviews · Klows" };

// Step 11: the store's reviews, newest first, with a Reply button on each one without a
// reply. Reached from the Dashboard's Reviews card.
export default async function VendorReviewsPage() {
  const { supabase } = await requireRole("vendor");

  let store: MyStore | null;
  let reviews: Review[];
  try {
    store = await getMyStore(supabase);
    reviews = store ? await loadStoreReviews(supabase, store.id) : [];
  } catch (err) {
    console.error("Loading reviews failed:", err);
    return (
      <main>
        <TopBar title="Reviews" fallback="/vendor" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your reviews"
          actions={
            <Link href="/vendor/reviews" className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }
  // The layout already shows "Set up your store" for an account without a store.
  if (!store) return null;

  return (
    <main>
      <TopBar title="Reviews" fallback="/vendor" />
      {reviews.length ? (
        <ReviewsBoard reviews={reviews} timeZone={store.timezone} storeName={store.name} />
      ) : (
        <EmptyState emoji="⭐" tone="yellow" title="No reviews yet">
          When customers rate their completed orders, their reviews show here and you can reply.
        </EmptyState>
      )}
    </main>
  );
}
