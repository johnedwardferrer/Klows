import Link from "next/link";
import { FoodArt } from "@/components/food-art";
import { categoryOf } from "@/lib/categories";
import { formatPrice } from "@/lib/format";
import { STATUS_LABEL, canAddToCart, vendorStatus, type NearbyVendor, type Product } from "@/lib/vendors";
import { AddButton } from "./add-button";
import { OverBudgetTag } from "./budget-bits";
import { Pill } from "@/components/ui/status-pill";

type VendorState = Pick<NearbyVendor, "id" | "name" | "is_open" | "open_now" | "full_today"> & {
  opens_at?: string | null;
};

// Why a product can't be added to the cart now, or null when it can. Step 21: a store
// taking pre-orders (closed now, opens later today) takes food into the cart.
export function productBlock(product: Product, vendor: VendorState): string | null {
  if (!product.is_available) return "Unavailable";
  return canAddToCart(vendor) ? null : STATUS_LABEL[vendorStatus(vendor)];
}

// Step 12: one of the store's top 3 most ordered items (store_rank from best_sellers() or
// store_best_sellers()). Ube, like other highlights; no count is shown.
export function BestSellerTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap text-primary ${className}`}
    >
      <span aria-hidden="true">★</span>Best seller
    </span>
  );
}

// Grid card (Home "Best sellers" / "Order again", Browse "Food" tab).
export function ProductCard({
  product,
  vendor,
  bestSeller = false,
  className = "",
}: {
  product: Product;
  vendor: VendorState;
  bestSeller?: boolean;
  className?: string;
}) {
  const block = productBlock(product, vendor);
  const tone = categoryOf(product.category)?.tone ?? "mint";
  return (
    <div className={`relative flex min-w-0 flex-col rounded-card bg-surface px-2 pt-2 pb-3 shadow-card transition-shadow hover:shadow-raised ${className}`}>
      <Link
        href={`/product/${product.id}`}
        aria-label={product.name}
        className="absolute inset-0 z-[1] rounded-card"
      />
      {block && (
        <span className="absolute top-3.5 left-3.5 z-[2] rounded-full bg-ink/80 px-2 py-0.5 text-[11.5px] font-semibold text-white">
          {block}
        </span>
      )}
      <FoodArt emoji={product.emoji} tone={tone} photoUrl={product.photo_url} dim={!!block} className="w-full" />
      {bestSeller && <BestSellerTag className="mx-1 mt-2.5 self-start" />}
      <div className={`mx-1 ${bestSeller ? "mt-1.5" : "mt-2.5"} mb-0.5 line-clamp-2 text-[14.5px] leading-tight font-semibold`}>
        {product.name}
      </div>
      <div className="mx-1 truncate text-[12.5px] text-muted">{vendor.name}</div>
      <div className="mx-1 mt-auto flex items-center justify-between pt-2">
        <span className="text-base font-bold tabular-nums">{formatPrice(product.price)}</span>
        {!block && <AddButton product={product} vendor={vendor} />}
      </div>
    </div>
  );
}

// List row on the storefront menu.
export function ProductRow({
  product,
  vendor,
  bestSeller = false,
}: {
  product: Product;
  vendor: VendorState;
  bestSeller?: boolean;
}) {
  const block = productBlock(product, vendor);
  const tone = categoryOf(product.category)?.tone ?? "mint";
  return (
    <div className="relative flex items-center gap-3 p-3.5 transition-colors hover:bg-bg">
      <Link
        href={`/product/${product.id}`}
        aria-label={product.name}
        className="absolute inset-0 z-[1]"
      />
      <FoodArt emoji={product.emoji} tone={tone} photoUrl={product.photo_url} dim={!!block} className="w-[74px]" />
      <div className="min-w-0 flex-1">
        {bestSeller && <BestSellerTag className="mb-1" />}
        <div className="text-[15.5px] leading-tight font-semibold">{product.name}</div>
        {product.description && (
          <div className="mt-0.5 line-clamp-2 text-[13px] text-muted">{product.description}</div>
        )}
        <div className="mt-1.5 flex items-center gap-2">
          <span className="text-base font-bold tabular-nums">{formatPrice(product.price)}</span>
          {!product.is_available && (
            <Pill tone="neutral">Unavailable</Pill>
          )}
          <OverBudgetTag price={product.price} />
        </div>
      </div>
      {!block && <AddButton product={product} vendor={vendor} />}
    </div>
  );
}
