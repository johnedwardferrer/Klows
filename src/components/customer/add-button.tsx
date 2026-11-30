"use client";

import { Icon } from "@/components/icons";
import type { Product } from "@/lib/vendors";
import { useCart } from "./cart-provider";

// The mango "+" button: adds one of this food to the cart straight away.
// If the cart holds another store's food, the cart asks first.
export function AddButton({ product, vendor }: { product: Product; vendor: { id: string; name: string } }) {
  const { add } = useCart();
  return (
    <button
      type="button"
      onClick={() =>
        add(
          vendor,
          {
            productId: product.id,
            name: product.name,
            price: product.price,
            emoji: product.emoji,
            category: product.category,
          },
          1,
        )
      }
      aria-label={`Add 1 ${product.name} to cart`}
      className="relative z-[2] grid h-11 w-11 flex-none place-items-center rounded-full bg-accent text-on-accent active:scale-95"
    >
      <Icon name="plus" />
    </button>
  );
}
