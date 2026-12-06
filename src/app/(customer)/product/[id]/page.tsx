import type { Metadata } from "next";
import Link from "next/link";
import { ActionBar } from "@/components/customer/action-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Pill } from "@/components/ui/status-pill";
import { TopBar } from "@/components/ui/top-bar";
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
  customerProduct,
  numericVendor,
  vendorStatus,
  type ProductRow,
  type StoreVendor,
} from "@/lib/vendors";
import { OPTION_GROUP_COLUMNS, toGroups } from "@/lib/product-options";
import { clock } from "@/lib/serve-time";
import { ProductActions } from "./product-actions";
import { buttonClass } from "@/components/ui/button";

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
  const [vendorRes, groupsRes] = productRow
    ? await Promise.all([
        supabase.rpc("get_vendor", { p_vendor_id: (productRow as ProductRow).vendor_id }),
        supabase.from("option_groups").select(OPTION_GROUP_COLUMNS).eq("product_id", id),
      ])
    : [null, null];

  if (error || vendorRes?.error || groupsRes?.error) {
    console.error("Loading product failed:", error?.message ?? vendorRes?.error?.message ?? groupsRes?.error?.message);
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
              className={buttonClass()}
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
  const product = customerProduct(productRow as ProductRow);
  const vendor = numericVendor(vendorRow);
  const groups = toGroups((groupsRes?.data ?? []) as Parameters<typeof toGroups>[0]);

  const status = vendorStatus(vendor);
  // Step 21: a store taking pre-orders (closed now, opens later today) can be added to.
  const ok = product.is_available && (status === "open" || status === "preorder");
  const why = product.options_blocked
    ? `No ${product.options_blocked.toLowerCase()} choice is available right now, so this can't be ordered.`
    : !product.is_available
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
          className="mx-auto w-full max-w-[360px] rounded-card!"
        />
      </div>
      <div className="px-4 pt-[18px]">
        <div className="mb-2 flex flex-wrap gap-2">
          {category && <Pill tone="neutral">{category.name}</Pill>}
          {ok ? <Pill tone="open">Available</Pill> : <Pill tone="busy">Not available now</Pill>}
        </div>
        <h1 className="text-[25px] leading-tight font-bold tracking-tight">{product.name}</h1>
        <div className="mt-1.5 text-2xl font-bold text-primary">{formatPrice(product.price)}</div>
        {product.description && <p className="mt-2.5 text-muted">{product.description}</p>}

        {!ok && (
          <div
            className="mt-4 flex gap-2.5 rounded-btn bg-busy-soft px-3.5 py-3 text-[13.5px] leading-snug text-busy-ink"
            role="status"
          >
            <Icon name="info" className="mt-px h-[18px] w-[18px]" />
            <span>{why}</span>
          </div>
        )}

        {ok && status === "preorder" && vendor.opens_at && (
          <div
            className="mt-4 flex gap-2.5 rounded-btn bg-primary-soft px-3.5 py-3 text-[13.5px] leading-snug text-primary-dark"
            role="status"
          >
            <Icon name="clock" className="mt-px h-[18px] w-[18px]" />
            <span>
              {vendor.name} opens at {clock(new Date(vendor.opens_at), vendor.timezone)}. You can pre-order now for
              later today: pick the time at checkout.
            </span>
          </div>
        )}

        {ok && <ProductActions product={product} vendor={{ id: vendor.id, name: vendor.name }} groups={groups} />}

        <Link
          href={`/store/${vendor.id}`}
          className="mt-6 flex items-center gap-3 rounded-card bg-surface p-4 shadow-card"
        >
          <FoodArt emoji={product.emoji} tone={toneFor(vendor.id)} round className="w-[52px]" />
          <div className="min-w-0 flex-1">
            <div className="font-bold">{vendor.name}</div>
            <div className="text-[13px] text-muted">
              Ready in about {formatMinutes(vendor.prep_minutes)} · {fulfillmentText(vendor)}
            </div>
          </div>
          <Icon name="chev" className="h-5 w-5 text-muted" />
        </Link>
      </div>

      {!ok && (
        <ActionBar>
          <Link href={`/store/${vendor.id}`} className={buttonClass("secondary", "w-full")}>
            See other food from this vendor
          </Link>
        </ActionBar>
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
            className={buttonClass()}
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
