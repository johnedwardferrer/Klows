import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/ui/stars";
import { Pill } from "@/components/ui/status-pill";
import { TopBar } from "@/components/ui/top-bar";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireRole } from "@/lib/auth/require-role";
import { formatDateTime, formatPrice } from "@/lib/format";
import { ACTION_LABELS, STATUS_LABELS, TARGET_LABELS, timeAgo, type AdminAction, type TargetType } from "@/lib/reports";
import { AdminActions, type AdminOption } from "./admin-actions";

export const metadata: Metadata = { title: "Report · Klows admin" };

type Report = {
  id: number;
  target_type: TargetType;
  target_id: string;
  reason: string;
  note: string | null;
  status: "open" | "resolved" | "dismissed";
  admin_note: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
};

type StoreTarget = {
  id: string;
  name: string;
  vendor_type: string | null;
  description: string | null;
  area: string | null;
  city: string | null;
  timezone: string;
  created_at: string;
  suspended: boolean;
  owner_id: string;
  owner_name: string;
  owner_suspended: boolean;
  products: number;
  rating_avg: number | null;
  rating_count: number;
};

type ReviewTarget = {
  id: number;
  order_id: number;
  rating: number;
  comment: string | null;
  reviewer_name: string;
  created_at: string;
  vendor_reply: string | null;
  hidden: boolean;
  customer_id: string;
  customer_name: string;
  customer_suspended: boolean;
  store_id: string;
  store_name: string;
  store_suspended: boolean;
  timezone: string;
};

type OrderTarget = {
  id: number;
  status: string;
  fulfillment: string;
  total: number;
  note: string | null;
  created_at: string;
  timezone: string;
  store_id: string;
  store_name: string;
  store_suspended: boolean;
  owner_id: string;
  owner_name: string;
  owner_suspended: boolean;
  customer_id: string;
  customer_name: string;
  customer_suspended: boolean;
  items: { name: string; qty: number; price: number; options: { name: string }[] }[];
  history: { status: string; reason: string | null; created_at: string }[];
};

type UserTarget = {
  id: string;
  full_name: string;
  role: string;
  created_at: string;
  suspended: boolean;
  store_id: string | null;
  store_name: string | null;
};

type Detail = {
  report: Report;
  reporter: { id: string; name: string; role: string } | null;
  target: StoreTarget | ReviewTarget | OrderTarget | UserTarget | null;
  other_open: number;
  actions: { action: AdminAction; note: string | null; created_at: string; admin_name: string | null }[];
};

const card = "rounded-card bg-surface p-4 shadow-card";
const statusText = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ");

// One report (Step 17): what was reported, the target in full (the "link to it"), and the
// actions. Everything comes from admin_report(), which checks the admin role inside.
export default async function AdminReportPage({ params }: PageProps<"/admin/reports/[id]">) {
  const { supabase } = await requireRole("admin");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return <NotFound />;

  const { data, error } = await supabase.rpc("admin_report", { p_report_id: id });
  if (error) {
    console.error("Loading the report failed:", error.message);
    return (
      <main>
        <TopBar title={`Report #${id}`} fallback="/admin" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this report"
          actions={
            <Link href={`/admin/reports/${id}`} className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }
  const d = data as Detail | null;
  if (!d) return <NotFound />;

  const r = d.report;
  const { view, options } = target(d);

  return (
    <main>
      <TopBar title={`Report #${r.id}`} fallback="/admin" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        <section className={card} data-testid="report-summary">
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone="neutral">{TARGET_LABELS[r.target_type]}</Pill>
            <Pill tone="neutral">{r.reason}</Pill>
            <Pill tone={r.status === "open" ? "busy" : "open"}>{STATUS_LABELS[r.status]}</Pill>
          </div>
          {r.note ? (
            <p className="mt-2.5 text-[15px] [overflow-wrap:anywhere] whitespace-pre-line">&ldquo;{r.note}&rdquo;</p>
          ) : (
            <p className="mt-2.5 text-[14px] text-muted">No note.</p>
          )}
          <p className="mt-2 text-[13px] text-muted">
            Reported by {d.reporter?.name ?? "a removed account"}
            {d.reporter && ` (${d.reporter.role})`} · {timeAgo(r.created_at)}
          </p>
          {d.other_open > 0 && (
            <p className="mt-1 text-[13px] font-semibold text-busy-ink">
              {d.other_open} other open {d.other_open === 1 ? "report" : "reports"} about the same thing.
            </p>
          )}
          {r.status !== "open" && (
            <div className="mt-3 rounded-btn bg-bg px-3 py-2.5 text-[13.5px]">
              <p className="font-semibold">
                {STATUS_LABELS[r.status]} by {r.resolved_by_name ?? "an admin"}
                {r.resolved_at && ` · ${timeAgo(r.resolved_at)}`}
              </p>
              {r.admin_note && <p className="mt-0.5 [overflow-wrap:anywhere]">{r.admin_note}</p>}
            </div>
          )}
        </section>

        {view}

        {options.length > 0 || r.status === "open" ? (
          <AdminActions reportId={r.id} open={r.status === "open"} options={options} />
        ) : null}

        {d.actions.length > 0 && (
          <section className={card}>
            <h2 className="text-[17px] font-bold">What Klows did</h2>
            <ul className="mt-2 grid gap-2.5">
              {d.actions.map((a, i) => (
                <li key={i} className="text-[14px]">
                  <span className="font-semibold">{ACTION_LABELS[a.action] ?? a.action}</span>
                  <span className="text-muted">
                    {" "}
                    · {a.admin_name ?? "an admin"} · {timeAgo(a.created_at)}
                  </span>
                  {a.note && <p className="text-muted [overflow-wrap:anywhere]">&ldquo;{a.note}&rdquo;</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function suspendOption(kind: "store" | "account", id: string, name: string, suspended: boolean, who: string): AdminOption {
  if (kind === "store") {
    return suspended
      ? { label: "Unsuspend store", confirm: `Unsuspend ${name}?`, text: "Customers can see the store and order again.", change: { kind, id, on: false }, danger: false }
      : {
          label: "Suspend store",
          confirm: `Suspend ${name}?`,
          text: "Customers can't see it or order from it. Orders already placed can still be finished. The owner's account stays active.",
          change: { kind, id, on: true },
          danger: true,
        };
  }
  return suspended
    ? { label: `Unsuspend ${who}`, confirm: `Unsuspend ${name}?`, text: "They can use Klows again.", change: { kind, id, on: false }, danger: false }
    : {
        label: `Suspend ${who}`,
        confirm: `Suspend ${name}?`,
        text: "They can still log in, but only see \"Your account is suspended\": no orders, messages, reviews or reports. A vendor's store is hidden too.",
        change: { kind, id, on: true },
        danger: true,
      };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-2.5">
      <dt className="text-[13.5px] font-medium text-muted">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Flag({ on, text }: { on: boolean; text: string }) {
  return on ? (
    <span className="ml-1.5 inline-block align-middle">
      <Pill tone="busy">{text}</Pill>
    </span>
  ) : null;
}

// The reported thing in full, and the actions that fit it.
function target(d: Detail): { view: React.ReactNode; options: AdminOption[] } {
  const t = d.target;
  if (!t) {
    return {
      view: (
        <section className={card}>
          <p className="text-muted">This {TARGET_LABELS[d.report.target_type].toLowerCase()} was removed from Klows.</p>
        </section>
      ),
      options: [],
    };
  }

  if (d.report.target_type === "review") {
    const x = t as ReviewTarget;
    return {
      view: (
        <section className={card} data-testid="report-target">
          <h2 className="text-[17px] font-bold">
            Review of {x.store_name}
            <Flag on={x.hidden} text="Hidden" />
          </h2>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="font-semibold">{x.reviewer_name}</span>
            <span className="text-[12.5px] text-muted">{formatDateTime(x.created_at, x.timezone)}</span>
          </div>
          <div className="mt-1">
            <Stars value={x.rating} className="h-[15px] w-[15px]" />
          </div>
          {x.comment && <p className="mt-1.5 text-[15px] [overflow-wrap:anywhere] whitespace-pre-line">{x.comment}</p>}
          {x.vendor_reply && (
            <p className="mt-2 rounded-btn bg-bg px-3 py-2 text-[14px] [overflow-wrap:anywhere]">
              <span className="font-semibold">Store&apos;s reply:</span> {x.vendor_reply}
            </p>
          )}
          <dl className="mt-3 grid gap-2 text-[14.5px]">
            <Row label="Written by">
              {x.customer_name}
              <Flag on={x.customer_suspended} text="Suspended" />
            </Row>
            <Row label="Order">#{x.order_id}</Row>
          </dl>
        </section>
      ),
      options: [
        x.hidden
          ? { label: "Show review again", confirm: "Show this review again?", text: "Everyone sees it again, and it counts in the store's rating.", change: { kind: "review", id: x.id, on: false }, danger: false }
          : {
              label: "Hide review",
              confirm: "Hide this review?",
              text: "It disappears from the store page and doesn't count in the rating. The writer still sees it, marked \"Hidden by Klows\".",
              change: { kind: "review", id: x.id, on: true },
              danger: true,
            },
        suspendOption("account", x.customer_id, x.customer_name, x.customer_suspended, "reviewer"),
      ],
    };
  }

  if (d.report.target_type === "store") {
    const s = t as StoreTarget;
    return {
      view: (
        <section className={card} data-testid="report-target">
          <h2 className="text-[17px] font-bold">
            {s.name}
            <Flag on={s.suspended} text="Suspended" />
          </h2>
          {s.description && <p className="mt-1 text-[14.5px] text-muted [overflow-wrap:anywhere]">{s.description}</p>}
          <dl className="mt-3 grid gap-2 text-[14.5px]">
            {s.vendor_type && <Row label="Type">{s.vendor_type}</Row>}
            <Row label="Place">{[s.area, s.city].filter(Boolean).join(", ") || "Not set"}</Row>
            <Row label="Owner">
              {s.owner_name}
              <Flag on={s.owner_suspended} text="Suspended" />
            </Row>
            <Row label="Products">{s.products}</Row>
            <Row label="Rating">
              {s.rating_count ? `${Number(s.rating_avg).toFixed(1)} from ${s.rating_count} ${s.rating_count === 1 ? "review" : "reviews"}` : "No reviews"}
            </Row>
            <Row label="On Klows since">{formatDateTime(s.created_at, s.timezone)}</Row>
          </dl>
        </section>
      ),
      options: [
        suspendOption("store", s.id, s.name, s.suspended, "store"),
        suspendOption("account", s.owner_id, s.owner_name, s.owner_suspended, "owner's account"),
      ],
    };
  }

  if (d.report.target_type === "order") {
    const o = t as OrderTarget;
    return {
      view: (
        <section className={card} data-testid="report-target">
          <h2 className="text-[17px] font-bold">Order #{o.id}</h2>
          <dl className="mt-3 grid gap-2 text-[14.5px]">
            <Row label="Store">
              {o.store_name}
              <Flag on={o.store_suspended} text="Suspended" />
            </Row>
            <Row label="Vendor">
              {o.owner_name}
              <Flag on={o.owner_suspended} text="Suspended" />
            </Row>
            <Row label="Customer">
              {o.customer_name}
              <Flag on={o.customer_suspended} text="Suspended" />
            </Row>
            <Row label="Status">{statusText(o.status)}</Row>
            <Row label="Getting it">{statusText(o.fulfillment)}</Row>
            <Row label="Total">{formatPrice(o.total)}</Row>
            <Row label="Placed">{formatDateTime(o.created_at, o.timezone)}</Row>
            {o.note && <Row label="Note">{o.note}</Row>}
          </dl>
          <h3 className="mt-4 text-[15px] font-bold">Items</h3>
          <ul className="mt-1 grid gap-1 text-[14px]">
            {o.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {i.qty} × {i.name}
                  {i.options?.length ? <span className="text-muted"> ({i.options.map((x) => x.name).join(", ")})</span> : null}
                </span>
                <span className="flex-none">{formatPrice(Number(i.price) * i.qty)}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-4 text-[15px] font-bold">What happened</h3>
          <ul className="mt-1 grid gap-1 text-[14px]">
            {o.history.map((h, n) => (
              <li key={n}>
                <span className="font-semibold">{statusText(h.status)}</span>
                <span className="text-muted"> · {formatDateTime(h.created_at, o.timezone)}</span>
                {h.reason && <span className="text-muted"> · {h.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      ),
      options: [
        suspendOption("account", o.customer_id, o.customer_name, o.customer_suspended, "customer"),
        suspendOption("store", o.store_id, o.store_name, o.store_suspended, "store"),
      ],
    };
  }

  const u = t as UserTarget;
  return {
    view: (
      <section className={card} data-testid="report-target">
        <h2 className="text-[17px] font-bold">
          {u.full_name}
          <Flag on={u.suspended} text="Suspended" />
        </h2>
        <dl className="mt-3 grid gap-2 text-[14.5px]">
          <Row label="Account">{statusText(u.role)}</Row>
          {u.store_name && <Row label="Store">{u.store_name}</Row>}
        </dl>
      </section>
    ),
    options: u.role === "admin" ? [] : [suspendOption("account", u.id, u.full_name, u.suspended, "account")],
  };
}

function NotFound() {
  return (
    <main>
      <TopBar title="Report" fallback="/admin" />
      <EmptyState
        emoji="🔎"
        title="We couldn't find this report"
        actions={
          <Link href="/admin" className={buttonClass()}>
            Back to reports
          </Link>
        }
      />
    </main>
  );
}
