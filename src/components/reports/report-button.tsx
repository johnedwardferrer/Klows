"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-field";
import {
  MAX_REPORT_NOTE,
  REASONS_FOR,
  REASON_HINTS,
  REPORT_TITLES,
  checkReport,
  reportMessage,
  type ReportReason,
  type TargetType,
} from "@/lib/reports";

type ReportAction = (input: {
  targetType: TargetType;
  targetId: string;
  reason: ReportReason;
  note: string;
}) => Promise<{ ok: boolean; message: string }>;

// "Report" link + sheet (Step 17): pick a reason, add a note (required for "Other"),
// "Send report", then "Thanks, we'll look into it." The Server Action (customer or vendor)
// is passed in; the database decides what may be reported.
export function ReportButton({
  targetType,
  targetId,
  action,
  label = "Report",
  className = "",
}: {
  targetType: TargetType;
  targetId: string | number;
  action: ReportAction;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");

  function close() {
    setOpen(false);
    if (sent) {
      setReason(null);
      setNote("");
      setSent("");
    }
    setError("");
  }

  async function send() {
    const problem = checkReport({ reason, note });
    setError(problem);
    if (problem || !reason) return;
    setSending(true);
    let res: { ok: boolean; message: string };
    try {
      res = await action({ targetType, targetId: String(targetId), reason, note });
    } catch {
      res = { ok: false, message: reportMessage("NETWORK") };
    }
    setSending(false);
    if (res.ok) setSent(res.message);
    else setError(res.message);
  }

  const id = `report-${targetType}-${targetId}`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-1.5 px-1 text-[13.5px] font-semibold text-muted active:text-ink ${className}`}
      >
        <Icon name="flag" className="h-[17px] w-[17px]" />
        {label}
      </button>
      <BottomSheet
        open={open}
        onClose={close}
        title={REPORT_TITLES[targetType]}
        footer={
          sent ? (
            <Button block variant="secondary" onClick={close}>
              Done
            </Button>
          ) : (
            <Button block onClick={send} disabled={sending}>
              {sending ? "Sending…" : "Send report"}
            </Button>
          )
        }
      >
        {sent ? (
          <div className="grid justify-items-center gap-2 py-6 text-center" role="status">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
              <Icon name="check" className="h-7 w-7" />
            </span>
            <p className="text-[17px] font-bold">{sent}</p>
            <p className="text-[14px] text-muted">The Klows team checks every report.</p>
          </div>
        ) : (
          <div className="grid gap-3 pb-4">
            <p className="text-[14px] text-muted">Only the Klows team sees your report.</p>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-[13.5px] font-semibold">What&apos;s wrong?</legend>
              {REASONS_FOR[targetType].map((r) => (
                <label
                  key={r}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-btn border-[1.5px] px-3.5 py-2.5 ${
                    reason === r ? "border-primary bg-primary-soft" : "border-line bg-surface"
                  }`}
                >
                  <input
                    type="radio"
                    checked={reason === r}
                    onChange={() => {
                      setReason(r);
                      setError("");
                    }}
                    disabled={sending}
                    className="h-5 w-5 accent-primary"
                  />
                  <span className="grid">
                    <span className="text-[15px] font-semibold">{r}</span>
                    <span className="text-[12.5px] text-muted">{REASON_HINTS[r]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <TextAreaField
              label={reason === "Other" ? "What happened?" : "What happened? (optional)"}
              name={id}
              rows={3}
              maxLength={MAX_REPORT_NOTE + 50}
              value={note}
              hint={`${note.trim().length}/${MAX_REPORT_NOTE}`}
              disabled={sending}
              onChange={(e) => {
                setNote(e.target.value);
                setError("");
              }}
            />
            {error && <Notice tone="error">{error}</Notice>}
          </div>
        )}
      </BottomSheet>
    </>
  );
}
