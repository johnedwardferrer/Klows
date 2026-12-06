"use client";

import { Icon } from "@/components/icons";
import { MAX_QTY, MIN_QTY } from "@/lib/cart";

// Small − qty + control for cart rows. Buttons are 44 px touch targets.
export function QtyStepper({
  qty,
  name,
  onChange,
}: {
  qty: number;
  name: string;
  onChange: (qty: number) => void;
}) {
  const btn =
    "grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card transition hover:text-primary disabled:opacity-40 disabled:hover:text-ink active:scale-95";
  return (
    <div className="inline-flex items-center rounded-full bg-line p-[3px]">
      <button
        type="button"
        onClick={() => onChange(qty - 1)}
        disabled={qty <= MIN_QTY}
        aria-label={`One less ${name}`}
        className={btn}
      >
        <Icon name="minus" className="h-4 w-4" />
      </button>
      <output aria-live="polite" aria-label={`Quantity of ${name}`} className="min-w-9 text-center font-bold tabular-nums">
        {qty}
      </output>
      <button
        type="button"
        onClick={() => onChange(qty + 1)}
        disabled={qty >= MAX_QTY}
        aria-label={`One more ${name}`}
        className={btn}
      >
        <Icon name="plus" className="h-4 w-4" />
      </button>
    </div>
  );
}
