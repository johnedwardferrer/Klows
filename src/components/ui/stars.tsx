import { breakdown, isNewStore, ratingLabel, ratingText, STAR_WORDS, type Rating } from "@/lib/reviews";

// Rating parts (Step 11). Stars use the `star` token only. No "use client": the server
// pages render these too; StarPicker is used inside client components.

const STAR = "M12 2.8l2.85 5.78 6.37.93-4.61 4.49 1.09 6.35L12 17.35l-5.7 3 1.09-6.35-4.61-4.49 6.37-.93z";

export function StarIcon({ filled = true, className = "h-4 w-4" }: { filled?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`flex-none ${filled ? "text-star" : "text-muted/30"} ${className}`}
      fill="currentColor"
    >
      <path d={STAR} />
    </svg>
  );
}

// Five stars for one review (whole stars), with the rating for screen readers.
export function Stars({ value, className = "h-4 w-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} filled={n <= value} className={className} />
      ))}
    </span>
  );
}

// "★ 4.6 (23)", or a "New" tag for a store with fewer than 3 reviews.
export function RatingBadge({ rating, className = "" }: { rating: Rating; className?: string }) {
  if (isNewStore(rating)) {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-[12px] font-semibold text-primary ${className}`}
        aria-label={ratingLabel(rating)}
        data-testid="rating"
      >
        New
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${className}`} aria-label={ratingLabel(rating)} data-testid="rating">
      <StarIcon className="h-[15px] w-[15px]" />
      <span aria-hidden="true">{ratingText(rating)}</span>
    </span>
  );
}

// The 5-to-1 bars with counts.
export function RatingBars({ ratings }: { ratings: number[] }) {
  return (
    <ul className="grid gap-1.5" aria-label="Stars breakdown">
      {breakdown(ratings).map((row) => (
        <li key={row.stars} className="grid grid-cols-[28px_1fr_28px] items-center gap-2 text-[13px]">
          <span className="inline-flex items-center gap-0.5 font-semibold">
            {row.stars}
            <StarIcon className="h-3 w-3" />
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <span className="block h-full rounded-full bg-star" style={{ width: `${row.pct}%` }} />
          </span>
          <span className="text-right text-muted">
            <span className="sr-only">{row.stars} stars: </span>
            {row.count}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Tap 1 to 5 stars (a radio group; each star is a 44 px target).
export function StarPicker({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (stars: number) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="flex justify-center" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}: ${STAR_WORDS[n]}`}
            disabled={disabled}
            onClick={() => onChange(n)}
            className="grid h-12 w-12 place-items-center rounded-btn active:scale-95 disabled:opacity-60"
            data-testid={`star-${n}`}
          >
            <StarIcon filled={value !== null && n <= value} className="h-9 w-9" />
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-center text-sm font-semibold text-muted" aria-live="polite">
        {value ? STAR_WORDS[value] : ""}
      </p>
    </div>
  );
}
