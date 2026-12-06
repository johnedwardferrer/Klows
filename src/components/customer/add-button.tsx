"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import type { Product } from "@/lib/vendors";
import { useCart } from "./cart-provider";

const PLUS =
  "relative z-[2] grid h-11 w-11 flex-none place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-95 active:scale-95";

// The mango "+" button: adds one of this food to the cart straight away.
// Food from another store goes in its own cart (each store is a separate order).
// A product with options (size, add-ons...) opens its page instead, to choose them.
export function AddButton({ product, vendor }: { product: Product; vendor: { id: string; name: string } }) {
  const { add } = useCart();
  if (product.has_options) {
    return (
      <Link href={`/product/${product.id}`} aria-label={`Choose options for ${product.name}`} className={PLUS}>
        <Icon name="plus" />
      </Link>
    );
  }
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
      className={PLUS}
    >
      <Icon name="plus" />
    </button>
  );
}
