import { RatingBars, StarIcon, Stars } from "@/components/ui/stars";
import { averageRating, ratingLabel, reviewDate, type Review } from "@/lib/reviews";

// Shared review parts for the storefront, the customer's order and the vendor screens.

// One review: name, stars, date, comment, and the store's reply under it.
export function ReviewItem({
  review,
  timeZone,
  storeName,
  footer,
  heading,
}: {
  review: Review;
  timeZone: string;
  storeName: string;
  footer?: React.ReactNode;
  heading?: React.ReactNode; // replaces the reviewer's name (e.g. "Order #1234")
}) {
  return (
    <article className="py-3.5" data-testid="review">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[14.5px] font-bold">{heading ?? review.reviewer_name}</span>
        <span className="flex-none text-[12.5px] text-muted">{reviewDate(review.created_at, timeZone)}</span>
      </div>
      <div className="mt-1">
        <Stars value={review.rating} className="h-[15px] w-[15px]" />
      </div>
      {review.comment && (
        <p className="mt-1.5 text-[14.5px] leading-snug [overflow-wrap:anywhere] whitespace-pre-line">{review.comment}</p>
      )}
      {review.vendor_reply && (
        <div className="mt-2.5 rounded-btn bg-bg px-3 py-2.5" data-testid="vendor-reply">
          <p className="text-[12.5px] font-semibold text-muted">Reply from {storeName}</p>
          <p className="mt-0.5 text-[14px] leading-snug [overflow-wrap:anywhere] whitespace-pre-line">
            {review.vendor_reply}
          </p>
        </div>
      )}
      {footer}
    </article>
  );
}

// Big average, stars count and the 5-to-1 bars. Fewer than 3 reviews: "New" instead of
// the average.
export function RatingSummary({ ratings }: { ratings: number[] }) {
  const avg = averageRating(ratings);
  const rating = { rating_avg: avg, rating_count: ratings.length };
  const isNew = ratings.length < 3;
  return (
    <div className="grid grid-cols-[96px_1fr] items-center gap-4">
      <div className="text-center" aria-label={ratingLabel(rating)} role="img">
        {isNew ? (
          <div className="text-xl font-bold text-primary">New</div>
        ) : (
          <div className="text-4xl leading-none font-bold tracking-tight">{avg!.toFixed(1)}</div>
        )}
        <div className="mt-1 flex justify-center gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <StarIcon key={n} filled={!isNew && avg !== null && n <= Math.round(avg)} className="h-3.5 w-3.5" />
          ))}
        </div>
        <div className="mt-1 text-[12.5px] text-muted">
          {ratings.length} {ratings.length === 1 ? "review" : "reviews"}
        </div>
      </div>
      <RatingBars ratings={ratings} />
    </div>
  );
}
