"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RatingSummary, ReviewItem } from "@/components/ui/review-parts";
import type { Review } from "@/lib/reviews";

const FIRST = 5;

// Storefront "Reviews": average, 5-to-1 bars, and reviews newest first with the store's
// replies. The 5 newest show first; "Show all reviews" shows the rest.
export function StoreReviews({
  reviews,
  timeZone,
  storeName,
}: {
  reviews: Review[];
  timeZone: string;
  storeName: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? reviews : reviews.slice(0, FIRST);
  return (
    <section id="reviews" className="mx-4 mt-8 scroll-mt-20 rounded-card bg-surface p-4 shadow-card" data-testid="store-reviews">
      <h2 className="mb-3 text-[17px] font-bold">Reviews</h2>
      {reviews.length === 0 ? (
        <p className="text-[14.5px] text-muted">No reviews yet. Order and be the first to rate this store.</p>
      ) : (
        <>
          <RatingSummary ratings={reviews.map((r) => r.rating)} />
          <div className="mt-3 divide-y divide-line border-t border-line">
            {shown.map((r) => (
              <ReviewItem key={r.id} review={r} timeZone={timeZone} storeName={storeName} />
            ))}
          </div>
          {reviews.length > FIRST && !all && (
            <Button block variant="secondary" className="mt-2" onClick={() => setAll(true)}>
              Show all {reviews.length} reviews
            </Button>
          )}
        </>
      )}
    </section>
  );
}
