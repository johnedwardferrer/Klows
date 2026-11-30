"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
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
    <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-[950] border-t border-line bg-white">
      <div className="mx-auto max-w-xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-full bg-[#E9ECE8] p-[3px]">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={qty <= MIN_QTY}
              aria-label="Decrease quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)] disabled:opacity-40"
            >
              <Icon name="minus" className="h-[17px] w-[17px]" />
            </button>
            <output aria-live="polite" aria-label="Quantity" className="min-w-[46px] text-center text-[19px] font-extrabold">
              {qty}
            </output>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={qty >= MAX_QTY}
              aria-label="Increase quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)] disabled:opacity-40"
            >
              <Icon name="plus" className="h-[17px] w-[17px]" />
            </button>
          </div>
          <button
            type="button"
            disabled
            aria-describedby="cart-soon"
            className="inline-flex min-h-[50px] flex-1 items-center justify-between gap-2 rounded-[14px] bg-accent px-4 font-bold text-ink disabled:opacity-50"
          >
            Add to cart
            <span>{formatPrice(price * qty)}</span>
          </button>
        </div>
        <p id="cart-soon" className="mt-1.5 text-center text-[12.5px] text-[#77847B]">
          The cart is coming soon.
        </p>
      </div>
    </div>
  );
}
