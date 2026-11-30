"use client";

import { Icon } from "@/components/icons";
import { overBudgetText } from "@/lib/browse-filters";
import { useBudget } from "./use-browse-prefs";

// Small "Over budget" tag on a storefront item priced above the customer's budget
// ("Spend up to" in the Browse filters). Shows nothing when no budget is set.
export function OverBudgetTag({ price }: { price: number }) {
  const max = useBudget();
  if (max === null || price <= max) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-line px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap text-muted">
      Over budget
    </span>
  );
}

// "₱50 over your ₱200 budget" under the cart / checkout total. A note only: it never
// blocks the order.
export function BudgetNote({ amount, className = "" }: { amount: number; className?: string }) {
  const text = overBudgetText(amount, useBudget());
  if (!text) return null;
  return (
    <p className={`flex items-center gap-1.5 text-[13px] font-semibold text-muted ${className}`}>
      <Icon name="wallet" className="h-4 w-4" />
      {text}
    </p>
  );
}
