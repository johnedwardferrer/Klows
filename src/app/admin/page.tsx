import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { chipClass } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Pill } from "@/components/ui/status-pill";
import { requireRole } from "@/lib/auth/require-role";
import {
  ACTION_LABELS,
  STATUS_LABELS,
  TARGET_LABELS,
  parseAdminFilter,
  stateLabel,
  timeAgo,
  type AdminFilter,
  type AdminLogRow,
  type AdminReportRow,
} from "@/lib/reports";
import { AdminHeader, AutoRefresh } from "./admin-parts";

export const metadata: Metadata = { title: "Admin · Klows" };

const FILTERS: { id: AdminFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "done", label: "Done" },
  { id: "log", label: "Log" },
];

// /admin (Step 17): open reports first (oldest first, so none waits forever), then
// "Done" (resolved and dismissed) and "Log" (every admin action).
export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const { supabase } = await requireRole("admin");
  const filter = parseAdminFilter((await searchParams).f);

  const [listRes, openRes] = await Promise.all([
    filter === "log" ? supabase.rpc("admin_log") : supabase.rpc("admin_reports", { p_status: filter }),
    filter === "open" ? Promise.resolve(null) : supabase.rpc("admin_reports", { p_status: "open" }),
  ]);
  const error = listRes.error ?? openRes?.error;
  const rows = (listRes.data ?? []) as (AdminReportRow | AdminLogRow)[];
  const openCount = filter === "open" ? rows.length : ((openRes?.data ?? []) as unknown[]).length;
  if (error) console.error("Loading the admin list failed:", error.message);

  return (
    <main>
      <AdminHeader />
      <AutoRefresh />
      <nav aria-label="Reports" className="flex gap-2 overflow-x-auto px-4 pt-4 pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id === "open" ? "/admin" : `/admin?f=${f.id}`}
            aria-current={f.id === filter ? "page" : undefined}
            className={chipClass(f.id === filter)}
          >
            {f.label}
            {f.id === "open" && !error && ` (${openCount})`}
          </Link>
        ))}
      </nav>

      {error ? (
        <>
          <EmptyState
            emoji="⚠️"
            tone="peach"
            title="We couldn't load the reports"
            actions={
              <Link href={filter === "open" ? "/admin" : `/admin?f=${filter}`} className={buttonClass()}>
                Try again
              </Link>
            }
          >
            Check your connection and try again.
          </EmptyState>
        </>
      ) : rows.length === 0 ? (
        <EmptyState emoji={filter === "log" ? "📋" : "✅"} title={EMPTY[filter].title}>
          {EMPTY[filter].text}
        </EmptyState>
      ) : filter === "log" ? (
        <ul className="mx-4 mt-3 divide-y divide-line rounded-card bg-surface shadow-card" data-testid="admin-log">
          {(rows as AdminLogRow[]).map((a) => (
            <li key={a.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold">{ACTION_LABELS[a.action] ?? a.action}</span>
                <span className="flex-none text-[12.5px] text-muted">{timeAgo(a.created_at)}</span>
              </div>
              <p className="mt-0.5 text-[14px] [overflow-wrap:anywhere]">
                {TARGET_LABELS[a.target_type]}: {a.target_title ?? "removed"}
              </p>
              {a.note && <p className="mt-0.5 text-[13.5px] text-muted [overflow-wrap:anywhere]">&ldquo;{a.note}&rdquo;</p>}
              <p className="mt-0.5 text-[12.5px] text-muted">
                By {a.admin_name ?? "an admin"}
                {a.report_id && (
                  <>
                    {" · "}
                    <Link href={`/admin/reports/${a.report_id}`} className="-my-3 inline-block py-3 font-semibold text-primary">
                      Report #{a.report_id}
                    </Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-3 px-4 pt-3" data-testid="admin-reports">
          {(rows as AdminReportRow[]).map((r) => (
            <li key={r.id}>
              <ReportCard report={r} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

const EMPTY: Record<AdminFilter, { title: string; text: string }> = {
  open: { title: "No open reports", text: "New reports from customers and vendors show up here." },
  done: { title: "Nothing closed yet", text: "Reports you resolve or dismiss show up here." },
  log: { title: "No actions yet", text: "Everything you hide, suspend or dismiss is saved here." },
};

function ReportCard({ report: r }: { report: AdminReportRow }) {
  const state = stateLabel(r.target_title === null ? null : r.target_state);
  return (
    <Link
      href={`/admin/reports/${r.id}`}
      className="block rounded-card bg-surface p-4 shadow-card active:bg-bg"
      data-testid="report-card"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone="neutral">{TARGET_LABELS[r.target_type]}</Pill>
        <Pill tone="neutral">{r.reason}</Pill>
        {state && <Pill tone="busy">{state}</Pill>}
        {r.status !== "open" && <Pill tone="open">{STATUS_LABELS[r.status]}</Pill>}
      </div>
      <p className="mt-2 font-bold [overflow-wrap:anywhere]">{r.target_title ?? "This was removed"}</p>
      {r.target_detail && <p className="mt-0.5 text-[14px] text-muted [overflow-wrap:anywhere]">{r.target_detail}</p>}
      {r.note && <p className="mt-1.5 text-[14px] [overflow-wrap:anywhere]">&ldquo;{r.note}&rdquo;</p>}
      <div className="mt-2 flex items-center justify-between gap-3 text-[12.5px] text-muted">
        <span className="min-w-0 truncate">
          By {r.reporter_name} ({r.reporter_role}) · {timeAgo(r.created_at)}
        </span>
        <span className="flex flex-none items-center gap-0.5 font-semibold text-primary">
          View <Icon name="chev" className="h-4 w-4" />
        </span>
      </div>
      {r.status !== "open" && r.admin_note && (
        <p className="mt-2 rounded-btn bg-bg px-3 py-2 text-[13px] [overflow-wrap:anywhere]">
          <span className="font-semibold">Note:</span> {r.admin_note}
        </p>
      )}
    </Link>
  );
}
