"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";

// place_order() accepts 1–99 of each item.
const MIN_QTY = 1;
const MAX_QTY = 99;

// Bottom bar on the product page: quantity picker and "Add to cart".
// The cart arrives in Step 6, so the button is disabled for now.
export function ProductActions({ price }: { price: number }) {
  const [qty, setQty] = useState(1);
  const step = (d: number) => setQty((q) => Math.min(MAX_QTY, Math.max(MIN_QTY, q + d)));

  return (
    <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-[950] border-t border-line bg-surface">
      <div className="mx-auto max-w-xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-full bg-line p-[3px]">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={qty <= MIN_QTY}
              aria-label="Decrease quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card disabled:opacity-40"
            >
              <Icon name="minus" className="h-[17px] w-[17px]" />
            </button>
            <output aria-live="polite" aria-label="Quantity" className="min-w-[46px] text-center text-[19px] font-bold">
              {qty}
            </output>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={qty >= MAX_QTY}
              aria-label="Increase quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card disabled:opacity-40"
            >
              <Icon name="plus" className="h-[17px] w-[17px]" />
            </button>
          </div>
          <button
            type="button"
            disabled
            aria-describedby="cart-soon"
            className={buttonClass("primary", "flex-1 justify-between px-4")}
          >
            Add to cart
            <span>{formatPrice(price * qty)}</span>
          </button>
        </div>
        <p id="cart-soon" className="mt-1.5 text-center text-[12.5px] text-muted">
          The cart is coming soon.
        </p>
      </div>
    </div>
  );
}
