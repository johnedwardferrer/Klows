import { STATUS_LABEL, type VendorStatus } from "@/lib/vendors";

const PILL_TONES = {
  green: "bg-green-soft text-primary",
  amber: "bg-[#FFEBC2] text-[#9A5B00]",
  grey: "bg-[#E9ECE8] text-ink-2",
  red: "bg-error-soft text-error",
} as const;

export type PillTone = keyof typeof PILL_TONES;

// Rounded label with a colored dot, like the prototype's .pill.
export function Pill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap ${PILL_TONES[tone]}`}
    >
      <span className="h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

const STATUS_TONE: Record<VendorStatus, PillTone> = {
  open: "green",
  full: "amber",
  closed_now: "grey",
  closed: "grey",
};

export function StatusPill({ status }: { status: VendorStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}
