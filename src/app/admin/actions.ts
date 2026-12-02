"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { MAX_REPORT_NOTE, adminMessage } from "@/lib/reports";
import { isUuid } from "@/lib/vendors";
import { isTimeoutError } from "@/lib/timeout";

// Admin writes (Step 17). Each checks the role here, and the database function checks the
// admin role again inside (NOT_ADMIN) and saves the action in admin_actions.

export type AdminResult = { ok: true } | { ok: false; message: string };

export type AdminChange =
  | { kind: "review"; id: number; on: boolean } // on = hidden
  | { kind: "store"; id: string; on: boolean } // on = suspended
  | { kind: "account"; id: string; on: boolean }; // on = suspended

function cleanNote(note: unknown): string | null | "TOO_LONG" {
  const t = typeof note === "string" ? note.trim() : "";
  if (t.length > MAX_REPORT_NOTE) return "TOO_LONG";
  return t || null;
}

function cleanReportId(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
}

function fail(error: { message: string }): AdminResult {
  if (isTimeoutError(error.message) || /fetch failed/i.test(error.message)) {
    return { ok: false, message: adminMessage("NETWORK") };
  }
  console.error("Admin action failed:", error.message);
  return { ok: false, message: adminMessage(error.message) };
}

export async function applyAdminChange(change: AdminChange, note: unknown, reportId: unknown): Promise<AdminResult> {
  const { supabase } = await requireRole("admin");
  const n = cleanNote(note);
  if (n === "TOO_LONG") return { ok: false, message: adminMessage("NOTE_TOO_LONG") };
  const report = cleanReportId(reportId);
  const on = change?.on === true;

  let res;
  if (change?.kind === "review" && Number.isSafeInteger(change.id) && change.id > 0) {
    res = await supabase.rpc("admin_set_review_hidden", { p_review_id: change.id, p_hidden: on, p_note: n, p_report_id: report });
  } else if (change?.kind === "store" && isUuid(change.id)) {
    res = await supabase.rpc("admin_set_store_suspended", { p_vendor_id: change.id, p_suspended: on, p_note: n, p_report_id: report });
  } else if (change?.kind === "account" && isUuid(change.id)) {
    res = await supabase.rpc("admin_set_account_suspended", { p_user_id: change.id, p_suspended: on, p_note: n, p_report_id: report });
  } else {
    return { ok: false, message: adminMessage(undefined) };
  }
  if (res.error) return fail(res.error);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function dismissReport(reportId: unknown, note: unknown): Promise<AdminResult> {
  const { supabase } = await requireRole("admin");
  const id = cleanReportId(reportId);
  if (!id) return { ok: false, message: adminMessage("REPORT_NOT_FOUND") };
  const n = cleanNote(note);
  if (n === "TOO_LONG") return { ok: false, message: adminMessage("NOTE_TOO_LONG") };
  if (!n) return { ok: false, message: adminMessage("NOTE_REQUIRED") };
  const { error } = await supabase.rpc("admin_dismiss_report", { p_report_id: id, p_note: n });
  if (error) return fail(error);
  revalidatePath("/admin", "layout");
  return { ok: true };
}
