"use client";

import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useCart } from "./cart-provider";
import type { CartCheck } from "./use-cart-check";
import { clock } from "@/lib/serve-time";
import { vendorStatus } from "@/lib/vendors";

// The cart's store was removed or (Step 17) suspended: get_vendor() returns nothing. The
// message comes from cartProblems(); this adds the way out, so checkout never just fails.
function StoreGone({ vendorId }: { vendorId: string }) {
  const { clear, carts } = useCart();
  return (
    <Button variant="secondary" block onClick={() => clear(vendorId)} data-testid="clear-gone-store">
      {carts.length > 1 ? "Remove this store's food" : "Clear cart"}
    </Button>
  );
}

// Messages from the fresh check of one store's cart: problems that stop checkout, or a
// price change. Step 21: on the cart, a store that is closed now but opens later today says
// it takes pre-orders (checkout explains it with the chosen time instead: preorderNote off).
export function CheckNotes({
  check,
  vendorId,
  preorderNote = true,
}: {
  check: CartCheck;
  vendorId: string;
  preorderNote?: boolean;
}) {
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
      {!check.vendor && <StoreGone vendorId={vendorId} />}
      {preorderNote && check.vendor?.opens_at && vendorStatus(check.vendor) === "preorder" && (
        <Notice tone="info">
          {check.vendor.name} opens at {clock(new Date(check.vendor.opens_at), check.vendor.timezone)}. You can
          pre-order for later today: pick the time at checkout.
        </Notice>
      )}
      {check.pricesChanged && <Notice tone="info">Some prices changed since you added the food. Your cart shows the current prices.</Notice>}
    </>
  );
}
