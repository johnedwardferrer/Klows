import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" imports and no Next.js imports, so scripts/test-admin.ts can call this directly.
import { isTimeoutError } from "./timeout.ts";
import { REPORT_SENT, checkReport, isTargetType, reportMessage } from "./reports.ts";

export type ReportResult = { ok: true; message: string } | { ok: false; message: string };

// Sends one report with the user's own session (Server Actions in both roles call this
// after requireRole()). submit_report() and RLS decide what the user may report.
export async function submitReportWith(supabase: SupabaseClient, input: unknown): Promise<ReportResult> {
  const i = (input ?? {}) as Record<string, unknown>;
  const targetType = i.targetType;
  const targetId = typeof i.targetId === "string" || typeof i.targetId === "number" ? String(i.targetId) : "";
  const reason = typeof i.reason === "string" ? i.reason : null;
  const note = typeof i.note === "string" ? i.note : "";

  if (!isTargetType(targetType) || !targetId || targetId.length > 64) {
    return { ok: false, message: reportMessage("TARGET_NOT_FOUND") };
  }
  const problem = checkReport({ reason, note });
  if (problem) return { ok: false, message: problem };

  const { error } = await supabase.rpc("submit_report", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_reason: reason,
    p_note: note.trim() || null,
  });
  if (error) {
    if (isTimeoutError(error.message) || /fetch failed/i.test(error.message)) return { ok: false, message: reportMessage("NETWORK") };
    if (!["ALREADY_REPORTED", "TARGET_NOT_FOUND"].includes(error.message)) {
      console.error("Sending the report failed:", error.message);
    }
    return { ok: false, message: reportMessage(error.message) };
  }
  return { ok: true, message: REPORT_SENT };
}
