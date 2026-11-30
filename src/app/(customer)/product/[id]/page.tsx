import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { Pill } from "@/components/customer/status-pill";
import { TopBar } from "@/components/customer/top-bar";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { categoryOf, toneFor } from "@/lib/categories";
import { formatMinutes, formatPrice } from "@/lib/format";
import {
  PRODUCT_COLUMNS,
  STATUS_WHY,
  fulfillmentText,
  isUuid,
  numericProduct,
  numericVendor,
  vendorStatus,
  type Product,
  type StoreVendor,
} from "@/lib/vendors";
import { ProductActions } from "./product-actions";

export const metadata: Metadata = { title: "Food · Klows" };

type Props = { params: Promise<{ id: string }> };

// One product: picture, price, description, availability, and a quantity picker.
export default async function ProductPage({ params }: Props) {
  const { supabase } = await requireRole("customer");
  const { id } = await params;
  if (!isUuid(id)) return <ProductNotFound />;

  const { data: productRow, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  const vendorRes = productRow
    ? await supabase.rpc("get_vendor", { p_vendor_id: (productRow as Product).vendor_id })
    : null;

  if (error || vendorRes?.error) {
    console.error("Loading product failed:", error?.message ?? vendorRes?.error?.message);
    return (
      <main>
        <TopBar title="Food" fallback="/browse" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this food"
          actions={
            <Link
              href={`/product/${id}`}
              className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 font-bold text-ink"
            >
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }

  const vendorRow = (vendorRes?.data as StoreVendor[] | null | undefined)?.[0];
  if (!productRow || !vendorRow) return <ProductNotFound />;
  const product = numericProduct(productRow as Product);
  const vendor = numericVendor(vendorRow);

  const status = vendorStatus(vendor);
  const ok = product.is_available && status === "open";
  const why = !product.is_available
    ? "The vendor marked this as unavailable for now."
    : STATUS_WHY[status];
  const category = categoryOf(product.category);

  return (
    <main className="pb-[110px]">
      <TopBar title={vendor.name} fallback={`/store/${vendor.id}`} />
      <div className="px-[18px] pt-[18px]">
        <FoodArt
          emoji={product.emoji}
          tone={category?.tone ?? "mint"}
          photoUrl={product.photo_url}
          dim={!ok}
          className="mx-auto w-full max-w-[360px] rounded-[28px]!"
        />
      </div>
      <div className="px-4 pt-[18px]">
        <div className="mb-2 flex flex-wrap gap-2">
          {category && <Pill tone="grey">{category.name}</Pill>}
          {ok ? <Pill tone="green">Available</Pill> : <Pill tone="amber">Not available now</Pill>}
        </div>
        <h1 className="text-[25px] leading-tight font-extrabold">{product.name}</h1>
        <div className="mt-1.5 text-2xl font-extrabold text-primary">{formatPrice(product.price)}</div>
        {product.description && <p className="mt-2.5 text-ink-2">{product.description}</p>}

        {!ok && (
          <div
            className="mt-3.5 flex gap-2.5 rounded-[14px] bg-[#FFEBC2] px-3.5 py-3 text-[13.5px] leading-snug text-[#6B4000]"
            role="status"
          >
            <Icon name="info" className="mt-px h-[18px] w-[18px]" />
            <span>{why}</span>
          </div>
        )}

        <Link
          href={`/store/${vendor.id}`}
          className="mt-[18px] flex items-center gap-3 rounded-[20px] bg-white p-4 shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]"
        >
          <FoodArt emoji={product.emoji} tone={toneFor(vendor.id)} round className="w-[52px]" />
          <div className="min-w-0 flex-1">
            <div className="font-bold">{vendor.name}</div>
            <div className="text-[13px] text-ink-2">
              Ready in about {formatMinutes(vendor.prep_minutes)} · {fulfillmentText(vendor)}
            </div>
          </div>
          <Icon name="chev" className="h-5 w-5 text-[#77847B]" />
        </Link>
      </div>

      {ok ? (
        <ProductActions price={product.price} />
      ) : (
        <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-[950] border-t border-line bg-white">
          <div className="mx-auto max-w-xl px-4 py-3">
            <Link
              href={`/store/${vendor.id}`}
              className="flex min-h-[50px] w-full items-center justify-center rounded-[14px] bg-white px-5 font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
            >
              See other food from this vendor
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}

function ProductNotFound() {
  return (
    <main>
      <TopBar title="Food" fallback="/browse" />
      <EmptyState
        emoji="🍽️"
        title="This food is no longer on the menu"
        actions={
          <Link
            href="/browse"
            className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 font-bold text-ink"
          >
            Browse food
          </Link>
        }
      >
        It may have been removed, or the link is wrong.
      </EmptyState>
    </main>
  );
}
