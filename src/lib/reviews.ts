import type { SupabaseClient } from "@supabase/supabase-js";

// Ratings and reviews (Step 11). Pure rules (shown text, the "New" rule, the 5-to-1
// breakdown, the comment and reply checks, error messages) plus small loaders. The
// database decides who may review or reply (RLS, submit_review(), reply_to_review()).
// reviews.customer_id is hidden: always select REVIEW_COLUMNS, never select('*').

export type Review = {
  id: number;
  order_id: number;
  vendor_id: string;
  rating: number;
  comment: string | null;
  reviewer_name: string; // "Juan D."
  created_at: string;
  vendor_reply: string | null;
  replied_at: string | null;
  // Step 17: set when Klows hid the review. Only its writer (and the admin) can still read
  // it; everyone else never gets the row (RLS).
  hidden_at: string | null;
};

export const REVIEW_COLUMNS =
  "id, order_id, vendor_id, rating, comment, reviewer_name, created_at, vendor_reply, replied_at, hidden_at";

// A store needs this many reviews before its average is shown; fewer = "New".
export const MIN_REVIEWS = 3;
export const MAX_REVIEW_TEXT = 500;

export type Rating = { rating_avg: number | null; rating_count: number };

export function isNewStore(r: Rating): boolean {
  return r.rating_count < MIN_REVIEWS || r.rating_avg === null;
}

// "4.6 (23)", or "New" for a store with fewer than 3 reviews.
export function ratingText(r: Rating): string {
  return isNewStore(r) ? "New" : `${r.rating_avg!.toFixed(1)} (${r.rating_count})`;
}

// Screen reader version: "Rated 4.6 out of 5 from 23 reviews" / "New store, not rated yet".
export function ratingLabel(r: Rating): string {
  if (isNewStore(r)) {
    return r.rating_count === 0
      ? "New store, no reviews yet"
      : `New store, ${r.rating_count} ${r.rating_count === 1 ? "review" : "reviews"} so far`;
  }
  return `Rated ${r.rating_avg!.toFixed(1)} out of 5 from ${r.rating_count} reviews`;
}

// What each number of stars means, for the star picker.
export const STAR_WORDS = ["", "Bad", "Not good", "Okay", "Good", "Great"] as const;

// Average of a list of ratings, rounded to 1 decimal like the database (null when empty).
export function averageRating(ratings: number[]): number | null {
  if (!ratings.length) return null;
  const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  return Math.round(avg * 10 + Number.EPSILON) / 10;
}

// Rows for the 5-to-1 bars: how many reviews gave each number of stars, and the bar width.
export function breakdown(ratings: number[]): { stars: number; count: number; pct: number }[] {
  const total = ratings.length;
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = ratings.filter((r) => r === stars).length;
    return { stars, count, pct: total ? Math.round((count / total) * 100) : 0 };
  });
}

// The comment or reply checks (same limits as the database). Returns a message or "".
export function checkReviewText(text: string, kind: "comment" | "reply"): string {
  const t = text.trim();
  if (kind === "reply" && !t) return "Write a reply first.";
  if (t.length > MAX_REVIEW_TEXT) {
    return `Keep it to ${MAX_REVIEW_TEXT} characters (now ${t.length}).`;
  }
  return "";
}

export function checkRating(rating: number | null): string {
  return rating && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? "" : "Tap the stars to rate your order.";
}

export const REVIEW_CODES = [
  "ORDER_NOT_FOUND",
  "ORDER_NOT_COMPLETED",
  "ALREADY_REVIEWED",
  "INVALID_RATING",
  "COMMENT_TOO_LONG",
  "REVIEW_NOT_FOUND",
  "ALREADY_REPLIED",
  "REPLY_REQUIRED",
  "REPLY_TOO_LONG",
  "ACCOUNT_SUSPENDED",
] as const;

// One clear message per submit_review() / reply_to_review() error code.
export function reviewMessage(code: string | undefined): string {
  switch (code) {
    case "ORDER_NOT_FOUND":
      return "We couldn't find this order.";
    case "ORDER_NOT_COMPLETED":
      return "You can rate an order once it's completed.";
    case "ALREADY_REVIEWED":
      return "You already rated this order.";
    case "INVALID_RATING":
      return "Tap the stars to rate your order.";
    case "COMMENT_TOO_LONG":
      return `Keep your comment to ${MAX_REVIEW_TEXT} characters.`;
    case "REVIEW_NOT_FOUND":
      return "We couldn't find this review.";
    case "ALREADY_REPLIED":
      return "You already replied to this review.";
    case "REPLY_REQUIRED":
      return "Write a reply first.";
    case "REPLY_TOO_LONG":
      return `Keep your reply to ${MAX_REVIEW_TEXT} characters.`;
    case "ACCOUNT_SUSPENDED":
      return "Your account is suspended, so you can't write reviews or replies.";
    case "NETWORK":
      return "We couldn't reach Klows. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

// "Nov 30, 2026"
export function reviewDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-PH", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(
    new Date(iso),
  );
}

// --- Loading (server or browser client) ---

function numericReview(r: Review): Review {
  return { ...r, id: Number(r.id), order_id: Number(r.order_id), rating: Number(r.rating) };
}

// Every visible review of one store, newest first. Hidden reviews are left out even for
// their writer (RLS lets the writer read their own; the storefront still mustn't show it).
export async function loadStoreReviews(supabase: SupabaseClient, vendorId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from("reviews")
    .select(REVIEW_COLUMNS)
    .eq("vendor_id", vendorId)
    .is("hidden_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Review[]).map(numericReview);
}

// The reviews of these orders, by order id (the customer's own orders, or one vendor order).
export async function loadOrderReviews(supabase: SupabaseClient, orderIds: number[]): Promise<Map<number, Review>> {
  if (!orderIds.length) return new Map();
  const { data, error } = await supabase.from("reviews").select(REVIEW_COLUMNS).in("order_id", orderIds);
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as Review[]).map(numericReview).map((r) => [r.order_id, r]));
}
