"use client";

import { Icon } from "@/components/icons";

// − number + control with a typed-in number in the middle. Buttons are 44 px touch targets.
export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const btn =
    "grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card transition hover:text-primary disabled:opacity-40 disabled:hover:text-ink active:scale-95";
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="inline-flex items-center rounded-full bg-line p-[3px]">
      <button type="button" onClick={() => onChange(clamp(value - 1))} disabled={value <= min} aria-label={`Lower ${label}`} className={btn}>
        <Icon name="minus" className="h-4 w-4" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={String(value)}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ""));
          if (Number.isFinite(n)) onChange(clamp(n));
        }}
        className="h-11 w-12 bg-transparent text-center font-bold tabular-nums outline-none"
      />
      <button type="button" onClick={() => onChange(clamp(value + 1))} disabled={value >= max} aria-label={`Raise ${label}`} className={btn}>
        <Icon name="plus" className="h-4 w-4" />
      </button>
    </div>
  );
}
