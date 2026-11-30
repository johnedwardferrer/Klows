"use client";

import { useState } from "react";
import { useCart } from "@/components/customer/cart-provider";
import { ActionBar } from "@/components/customer/action-bar";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { MAX_QTY, MIN_QTY } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/vendors";

// Bottom bar on the product page: quantity picker and "Add to cart".
export function ProductActions({ product, vendor }: { product: Product; vendor: { id: string; name: string } }) {
  const { add, cart } = useCart();
  const [qty, setQty] = useState(1);
  const step = (d: number) => setQty((q) => Math.min(MAX_QTY, Math.max(MIN_QTY, q + d)));
  const inCart = cart?.items.find((i) => i.productId === product.id)?.qty ?? 0;

  return (
    <ActionBar>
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
        <Button
          className="flex-1 justify-between! px-4"
          onClick={() => {
            add(
              vendor,
              {
                productId: product.id,
                name: product.name,
                price: product.price,
                emoji: product.emoji,
                category: product.category,
              },
              qty,
            );
            setQty(1);
          }}
        >
          Add to cart
          <span>{formatPrice(product.price * qty)}</span>
        </Button>
      </div>
      {inCart > 0 && cart?.vendorId === vendor.id && (
        <p className="mt-1.5 text-center text-[12.5px] text-muted">{inCart} already in your cart</p>
      )}
    </ActionBar>
  );
}
