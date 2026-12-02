// Reports and the admin area (Step 17). Pure rules: the reasons offered per target, the
// report check, error messages, and the admin's labels. The database decides who may
// report what (can_report(), RLS) and every admin action (admin_* functions).

export const TARGET_TYPES = ["store", "review", "order", "user"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export const REPORT_REASONS = ["Fake account", "Spam", "Abusive", "Unsafe food", "No-show", "Other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MAX_REPORT_NOTE = 500;

// The reasons that make sense for each kind of target (the database accepts all of them).
export const REASONS_FOR: Record<TargetType, readonly ReportReason[]> = {
  store: ["Fake account", "Spam", "Unsafe food", "Abusive", "Other"],
  review: ["Fake account", "Spam", "Abusive", "Other"],
  order: ["No-show", "Abusive", "Unsafe food", "Fake account", "Other"],
  user: ["Fake account", "Spam", "Abusive", "No-show", "Other"],
};

// A line under each reason, so people pick the right one.
export const REASON_HINTS: Record<ReportReason, string> = {
  "Fake account": "Not a real person or store",
  Spam: "Ads, nonsense or copied text",
  Abusive: "Rude, threatening or hateful",
  "Unsafe food": "Spoiled, unclean or made someone sick",
  "No-show": "Didn't show up or didn't hand over the order",
  Other: "Tell us what happened",
};

export const REPORT_TITLES: Record<TargetType, string> = {
  store: "Report this store",
  review: "Report this review",
  order: "Report a problem with this order",
  user: "Report this person",
};

export function isTargetType(v: unknown): v is TargetType {
  return typeof v === "string" && (TARGET_TYPES as readonly string[]).includes(v);
}

export function isReason(v: unknown): v is ReportReason {
  return typeof v === "string" && (REPORT_REASONS as readonly string[]).includes(v);
}

// The same checks as submit_report(). Returns a message, or "" when it can be sent.
export function checkReport(input: { reason: string | null; note: string }): string {
  if (!input.reason || !isReason(input.reason)) return "Choose a reason.";
  const note = input.note.trim();
  if (input.reason === "Other" && !note) return "Tell us what happened.";
  if (note.length > MAX_REPORT_NOTE) return `Keep it to ${MAX_REPORT_NOTE} characters (now ${note.length}).`;
  return "";
}

export const REPORT_SENT = "Thanks, we'll look into it.";

// One clear message per submit_report() error code.
export function reportMessage(code: string | undefined): string {
  switch (code) {
    case "ALREADY_REPORTED":
      return "You already reported this. We'll look into it.";
    case "TARGET_NOT_FOUND":
    case "INVALID_TARGET":
      return "We couldn't find what you're reporting. It may have been removed.";
    case "INVALID_REASON":
      return "Choose a reason.";
    case "NOTE_REQUIRED":
      return "Tell us what happened.";
    case "NOTE_TOO_LONG":
      return `Keep it to ${MAX_REPORT_NOTE} characters.`;
    case "ACCOUNT_SUSPENDED":
      return "Your account is suspended, so you can't send reports.";
    case "NOT_ALLOWED":
      return "Admin accounts can't send reports.";
    case "NETWORK":
      return "We couldn't send your report. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

// --- Admin ---

export type AdminFilter = "open" | "done" | "log";

export function parseAdminFilter(v: unknown): AdminFilter {
  return v === "done" || v === "log" ? v : "open";
}

export type AdminReportRow = {
  id: number;
  target_type: TargetType;
  target_id: string;
  reason: ReportReason;
  note: string | null;
  status: "open" | "resolved" | "dismissed";
  admin_note: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_name: string;
  reporter_role: string;
  resolved_by_name: string | null;
  target_title: string | null; // null = the target is gone (deleted)
  target_detail: string | null;
  target_state: string | null;
};

export type AdminLogRow = {
  id: number;
  action: AdminAction;
  target_type: TargetType;
  target_id: string;
  report_id: number | null;
  note: string | null;
  created_at: string;
  admin_name: string | null;
  target_title: string | null;
};

export const ADMIN_ACTIONS = [
  "hide_review",
  "unhide_review",
  "suspend_store",
  "unsuspend_store",
  "suspend_account",
  "unsuspend_account",
  "dismiss_report",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const ACTION_LABELS: Record<AdminAction, string> = {
  hide_review: "Hid a review",
  unhide_review: "Showed a review again",
  suspend_store: "Suspended a store",
  unsuspend_store: "Unsuspended a store",
  suspend_account: "Suspended an account",
  unsuspend_account: "Unsuspended an account",
  dismiss_report: "Dismissed a report",
};

export const TARGET_LABELS: Record<TargetType, string> = {
  store: "Store",
  review: "Review",
  order: "Order",
  user: "Account",
};

// The target's state as a short pill text, or "" for none.
export function stateLabel(state: string | null): string {
  switch (state) {
    case "suspended":
      return "Suspended";
    case "owner_suspended":
      return "Owner suspended";
    case "hidden":
      return "Hidden";
    case null:
      return "Removed";
    default:
      return "";
  }
}

export const STATUS_LABELS = { open: "Open", resolved: "Resolved", dismissed: "Dismissed" } as const;

// One clear message per admin function error code.
export function adminMessage(code: string | undefined): string {
  switch (code) {
    case "NOT_ADMIN":
      return "Only the admin account can do this.";
    case "REVIEW_NOT_FOUND":
      return "We couldn't find this review. It may have been removed.";
    case "STORE_NOT_FOUND":
      return "We couldn't find this store. It may have been removed.";
    case "USER_NOT_FOUND":
      return "We couldn't find this account. It may have been removed.";
    case "CANNOT_SUSPEND_ADMIN":
      return "Admin accounts can't be suspended.";
    case "REPORT_NOT_FOUND":
      return "We couldn't find this report.";
    case "REPORT_CLOSED":
      return "This report is already closed.";
    case "NOTE_REQUIRED":
      return "Write a note first: why are you dismissing it?";
    case "NOTE_TOO_LONG":
      return `Keep the note to ${MAX_REPORT_NOTE} characters.`;
    case "NETWORK":
      return "We couldn't save that. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

// "just now", "5 min ago", "3 h ago", "2 days ago". No time zone needed.
export function timeAgo(iso: string, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 day ago" : `${d} days ago`;
}
