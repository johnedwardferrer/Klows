"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { replyToReview, submitReport } from "@/app/vendor/actions";
import { ReportButton } from "@/components/reports/report-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ReviewItem } from "@/components/ui/review-parts";
import { TextAreaField } from "@/components/ui/text-field";
import { checkReviewText, MAX_REVIEW_TEXT, type Review } from "@/lib/reviews";

// A review on the vendor's screens, with a "Reply" button (sheet) when it has no reply yet.
// A reply is final; after sending, the server page is refreshed.
export function VendorReview({
  review,
  timeZone,
  storeName,
  heading,
  onReplied,
}: {
  review: Review;
  timeZone: string;
  storeName: string;
  heading?: React.ReactNode;
  onReplied?: () => unknown; // e.g. the order page's refetch
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    const problem = checkReviewText(text, "reply");
    setError(problem);
    if (problem) return;
    setSending(true);
    let res: Awaited<ReturnType<typeof replyToReview>>;
    try {
      res = await replyToReview(review.id, text);
    } catch {
      res = { ok: false, message: "We couldn't send your reply. Check your connection and try again." };
    }
    setSending(false);
    if (!res.ok) {
      setError(res.message);
      router.refresh();
      await onReplied?.();
      return;
    }
    setOpen(false);
    setText("");
    router.refresh();
    await onReplied?.();
  }

  return (
    <>
      <ReviewItem
        review={review}
        timeZone={timeZone}
        storeName={storeName}
        heading={heading}
        footer={
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {!review.vendor_reply ? (
              <Button variant="secondary" className="min-h-11 px-4 text-sm" onClick={() => setOpen(true)}>
                Reply
              </Button>
            ) : (
              <span />
            )}
            {/* Step 17: fake, spam or abusive review -> Klows checks it (the admin may hide it). */}
            <ReportButton targetType="review" targetId={review.id} action={submitReport} />
          </div>
        }
      />
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Reply to ${review.reviewer_name}`}
        footer={
          <Button block onClick={send} disabled={sending}>
            {sending ? "Sending…" : "Send reply"}
          </Button>
        }
      >
        <div className="grid gap-3 pb-4">
          <p className="text-[14px] text-muted">
            Your reply shows under this review on your store page. You can reply once, so read it over first.
          </p>
          <TextAreaField
            label="Your reply"
            name={`reply-${review.id}`}
            rows={4}
            maxLength={MAX_REVIEW_TEXT + 50}
            placeholder="Thank you for ordering!"
            value={text}
            hint={`${text.trim().length}/${MAX_REVIEW_TEXT}`}
            disabled={sending}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
          />
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </BottomSheet>
    </>
  );
}
