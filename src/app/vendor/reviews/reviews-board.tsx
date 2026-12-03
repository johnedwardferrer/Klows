"use client";

import { useState } from "react";
import { Chip } from "@/components/ui/chip";
import { RatingSummary } from "@/components/ui/review-parts";
import { VendorReview } from "@/components/vendor/review-reply";
import type { Review } from "@/lib/reviews";

// Summary and bars, "Needs reply" / "All" chips, and the reviews newest first.
export function ReviewsBoard({ reviews, timeZone, storeName }: { reviews: Review[]; timeZone: string; storeName: string }) {
  const needReply = reviews.filter((r) => !r.vendor_reply);
  const [filter, setFilter] = useState<"reply" | "all">(needReply.length ? "reply" : "all");
  const shown = filter === "reply" ? needReply : reviews;

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pt-4">
      <section className="rounded-card bg-surface p-4 shadow-card">
        <RatingSummary ratings={reviews.map((r) => r.rating)} />
        <p className="mt-3 text-[12.5px] text-muted">
          Customers can rate an order once it&apos;s completed. Stores with fewer than 3 reviews show as
          &quot;New&quot;.
        </p>
      </section>

      <div className="flex gap-2" role="group" aria-label="Show">
        <Chip on={filter === "reply"} check={false} onClick={() => setFilter("reply")}>
          Needs reply <span className="font-bold opacity-70">{needReply.length}</span>
        </Chip>
        <Chip on={filter === "all"} check={false} onClick={() => setFilter("all")}>
          All <span className="font-bold opacity-70">{reviews.length}</span>
        </Chip>
      </div>

      <section className="rounded-card bg-surface px-4 shadow-card">
        {shown.length ? (
          <div className="divide-y divide-line">
            {shown.map((r) => (
              <VendorReview
                key={r.id}
                review={r}
                timeZone={timeZone}
                storeName={storeName}
                heading={
                  <>
                    {r.reviewer_name} <span className="font-medium text-muted">· Order #{r.order_id}</span>
                  </>
                }
              />
            ))}
          </div>
        ) : (
          <p className="py-4 text-[14.5px] text-muted">You&apos;ve replied to every review. Nice!</p>
        )}
      </section>
    </div>
  );
}
