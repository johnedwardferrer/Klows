import { STATUS_LABEL, opensText, type VendorStatus } from "@/lib/vendors";

// Soft tinted pills. Status colors are for status only; closed is neutral grey.
const PILL_TONES = {
  open: { box: "bg-open-soft text-open-ink", dot: "bg-open" },
  busy: { box: "bg-busy-soft text-busy-ink", dot: "bg-busy" },
  neutral: { box: "bg-line text-ink", dot: "bg-muted" },
  error: { box: "bg-error-soft text-error-ink", dot: "bg-error" },
} as const;

export type PillTone = keyof typeof PILL_TONES;

// Fully rounded label with a colored dot.
export function Pill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  const t = PILL_TONES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap ${t.box}`}
    >
      <span className={`h-[7px] w-[7px] rounded-full ${t.dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

// On a made-up seeded store (vendors.is_demo): store cards and the storefront.
export function DemoTag() {
  return <Pill tone="neutral">Demo store</Pill>;
}

const STATUS_TONE: Record<VendorStatus, PillTone> = {
  open: "open",
  preorder: "neutral",
  full: "busy",
  closed_now: "neutral",
  closed: "neutral",
};

// Step 21: ube "Pre-order" tag next to "Opens 10:00 AM" (store cards, storefront, map).
export function PreorderTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-primary-soft px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap text-primary-dark ${className}`}
    >
      Pre-order
    </span>
  );
}

// A pre-order store (Step 21) shows "Opens 10:00 AM" + the "Pre-order" tag, so pass its
// `opensAt` and time zone.
export function StatusPill({
  status,
  opensAt,
  timeZone,
}: {
  status: VendorStatus;
  opensAt?: string | null;
  timeZone?: string;
}) {
  if (status === "preorder") {
    return (
      <>
        <Pill tone="neutral">{opensAt && timeZone ? opensText(opensAt, timeZone) : "Closed now"}</Pill>
        <PreorderTag />
      </>
    );
  }
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}
