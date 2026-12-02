"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-field";
import { MAX_REPORT_NOTE } from "@/lib/reports";
import { applyAdminChange, dismissReport, type AdminChange, type AdminResult } from "../../actions";

// One button per action the admin can take on this report's target (hide/show a review,
// suspend/unsuspend a store or account), plus "Dismiss report" while it is open. Each opens
// a confirm sheet with a note that is saved in the log (required to dismiss).
export type AdminOption = { label: string; confirm: string; text: string; change: AdminChange; danger: boolean };

export function AdminActions({
  reportId,
  open,
  options,
}: {
  reportId: number;
  open: boolean;
  options: AdminOption[];
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<AdminOption | "dismiss" | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");

  function show(s: AdminOption | "dismiss") {
    setSheet(s);
    setNote("");
    setError("");
  }

  async function run() {
    if (!sheet) return;
    if (sheet === "dismiss" && !note.trim()) {
      setError("Write a note first: why are you dismissing it?");
      return;
    }
    setSaving(true);
    let res: AdminResult;
    try {
      res =
        sheet === "dismiss"
          ? await dismissReport(reportId, note)
          : await applyAdminChange(sheet.change, note, open ? reportId : null);
    } catch {
      res = { ok: false, message: "We couldn't save that. Check your connection and try again." };
    }
    setSaving(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setDone(sheet === "dismiss" ? "Report dismissed." : `Done: ${sheet.label.toLowerCase()}.`);
    setSheet(null);
    router.refresh();
  }

  return (
    <section className="rounded-card bg-surface p-4 shadow-card" data-testid="admin-actions">
      <h2 className="text-[17px] font-bold">Actions</h2>
      <p className="mt-0.5 text-[13.5px] text-muted">
        {open
          ? "Taking an action resolves this report. Every action is saved in the log."
          : "This report is closed. You can still change what you did; it is saved in the log."}
      </p>
      {done && (
        <div className="mt-3">
          <Notice tone="info">{done}</Notice>
        </div>
      )}
      <div className="mt-3 grid gap-2.5">
        {options.map((o) => (
          <Button
            key={o.label}
            block
            variant={o.danger ? "primary" : "secondary"}
            onClick={() => show(o)}
          >
            {o.label}
          </Button>
        ))}
        {open && (
          <Button block variant="neutral" onClick={() => show("dismiss")}>
            Dismiss report
          </Button>
        )}
      </div>

      <BottomSheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === "dismiss" ? "Dismiss this report?" : (sheet?.confirm ?? "")}
        footer={
          <div className="grid gap-2.5">
            <Button block onClick={run} disabled={saving}>
              {saving ? "Saving…" : sheet === "dismiss" ? "Dismiss report" : `Yes, ${sheet?.label.toLowerCase() ?? ""}`}
            </Button>
            <Button block variant="neutral" onClick={() => setSheet(null)} disabled={saving}>
              Cancel
            </Button>
          </div>
        }
      >
        <div className="grid gap-3 pb-4">
          <p className="text-[14px] text-muted">
            {sheet === "dismiss"
              ? "Nothing changes for the person or store. Say why, so the log explains it."
              : sheet?.text}
          </p>
          <TextAreaField
            label={sheet === "dismiss" ? "Note" : "Note (optional)"}
            name="admin-note"
            rows={3}
            maxLength={MAX_REPORT_NOTE + 50}
            value={note}
            hint={`${note.trim().length}/${MAX_REPORT_NOTE}. Saved in the log; only admins see it.`}
            disabled={saving}
            onChange={(e) => {
              setNote(e.target.value);
              setError("");
            }}
          />
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </BottomSheet>
    </section>
  );
}
