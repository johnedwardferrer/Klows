"use client";

import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { CartCheck } from "./use-cart-check";

// Messages from the fresh check: problems that stop checkout, or a price change.
export function CheckNotes({ check }: { check: CartCheck }) {
  if (check.state === "loading") {
    return <p className="text-sm text-muted" role="status">Checking your cart with the store…</p>;
  }
  if (check.state === "error") {
    return (
      <div className="grid gap-2">
        <Notice tone="error">We couldn&apos;t check your cart with the store. Check your connection.</Notice>
        <Button variant="secondary" onClick={check.retry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <>
      {check.problems.messages.map((m) => (
        <div
          key={m}
          role="status"
          className="flex gap-2.5 rounded-btn bg-busy-soft px-3.5 py-3 text-[13.5px] leading-snug font-semibold text-busy-ink"
        >
          <Icon name="info" className="mt-px h-[18px] w-[18px]" />
          <span>{m}</span>
        </div>
      ))}
      {check.pricesChanged && <Notice tone="info">Some prices changed since you added the food. Your cart shows the current prices.</Notice>}
    </>
  );
}
