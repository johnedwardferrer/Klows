import { STATUS_LABEL, type VendorStatus } from "@/lib/vendors";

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
  full: "busy",
  closed_now: "neutral",
  closed: "neutral",
};

export function StatusPill({ status }: { status: VendorStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}
