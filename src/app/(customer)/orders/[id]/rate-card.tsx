"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ReviewItem } from "@/components/ui/review-parts";
import { StarPicker } from "@/components/ui/stars";
import { TextAreaField } from "@/components/ui/text-field";
import { checkRating, checkReviewText, MAX_REVIEW_TEXT } from "@/lib/reviews";
import type { TrackedOrder } from "@/lib/orders";
import { submitReview } from "../actions";

const card = "rounded-card bg-surface p-4 shadow-card";

// Step 11: "Rate your order" on a completed order. After sending it shows "Your review",
// and the store's reply when they answer (the page refreshes every 10 seconds).
export function RateCard({ order, onSent }: { order: TrackedOrder; onSent: () => Promise<void> }) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [commentError, setCommentError] = useState("");
  const [sending, setSending] = useState(false);

  if (order.status !== "completed") return null;

  if (order.review) {
    return (
      <section id="rate" className={`${card} scroll-mt-20`} data-testid="your-review">
        <h2 className="text-[17px] font-bold">Your review</h2>
        <ReviewItem
          review={order.review}
          timeZone={order.timezone}
          storeName={order.vendor_name}
          heading={<span className="font-semibold text-muted">You rated {order.vendor_name}</span>}
        />
        {order.review.hidden_at ? (
          // Step 17: the writer still sees it, so the rate card doesn't come back.
          <p className="rounded-btn bg-bg px-3 py-2.5 text-[13px] leading-snug text-muted" data-testid="review-hidden">
            <span className="font-semibold text-ink">Hidden by Klows.</span> After a report, Klows hid this review.
            Other people can&apos;t see it, and it doesn&apos;t count in the store&apos;s rating.
          </p>
        ) : (
          !order.review.vendor_reply && (
            <p className="text-[12.5px] text-muted">Thanks! The store can reply to your review here.</p>
          )
        )}
      </section>
    );
  }

  async function send() {
    const ratingProblem = checkRating(rating);
    const commentProblem = checkReviewText(comment, "comment");
    setError(ratingProblem);
    setCommentError(commentProblem);
    if (ratingProblem || commentProblem) return;
    setSending(true);
    let res: Awaited<ReturnType<typeof submitReview>>;
    try {
      res = await submitReview(order.id, rating!, comment);
    } catch {
      res = { ok: false, message: "We couldn't send your review. Check your connection and try again." };
    }
    if (!res.ok) setError(res.message);
    await onSent();
    setSending(false);
  }

  return (
    <section id="rate" className={`${card} scroll-mt-20`} data-testid="rate-card">
      <h2 className="text-[17px] font-bold">Rate your order</h2>
      <p className="mt-0.5 text-[14px] text-muted">How was your food from {order.vendor_name}?</p>
      <div className="mt-3">
        <StarPicker
          value={rating}
          disabled={sending}
          onChange={(n) => {
            setRating(n);
            setError("");
          }}
        />
      </div>
      <div className="mt-2">
        <TextAreaField
          label="Comment (optional)"
          name="review-comment"
          placeholder="What did you like? Anything to improve?"
          maxLength={MAX_REVIEW_TEXT + 50}
          value={comment}
          error={commentError}
          hint={`${comment.trim().length}/${MAX_REVIEW_TEXT}. Others will see your first name and last initial.`}
          disabled={sending}
          onChange={(e) => {
            setComment(e.target.value);
            setCommentError("");
          }}
        />
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <Button block className="mt-4" onClick={send} disabled={sending}>
        {sending ? "Sending…" : "Send review"}
      </Button>
    </section>
  );
}
