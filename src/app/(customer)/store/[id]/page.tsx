import type { Metadata } from "next";
import Link from "next/link";
import { DistanceFromMe } from "@/components/customer/distance-from-me";
import { StoreDeliveryNote, StoreServe } from "@/components/customer/store-serve";
import { HeartButton } from "@/components/customer/favorites-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductRow } from "@/components/customer/product-card";
import { DemoTag, Pill, StatusPill } from "@/components/ui/status-pill";
import { TopBar } from "@/components/ui/top-bar";
import { VendorBanner } from "@/components/customer/vendor-card";
import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { loadStoreReviews, type Review } from "@/lib/reviews";
import { bestSellerIds, type ProductRank } from "@/lib/recommendations";
import { StoreReviews } from "@/components/customer/store-reviews";
import { ReportButton } from "@/components/reports/report-button";
import { submitReport } from "../../actions";
import { RatingBadge } from "@/components/ui/stars";
import { CATEGORIES, toneFor } from "@/lib/categories";
import { formatMinutes, formatPrice } from "@/lib/format";
import { buttonClass } from "@/components/ui/button";
import {
  DAY_NAMES,
  PRODUCT_COLUMNS,
  STATUS_WHY,
  fulfillmentText,
  hoursText,
  isUuid,
  customerProduct,
  numericVendor,
  todayIn,
  vendorStatus,
  type Hours,
  type ProductRow as ProductDbRow,
  type StoreVendor,
} from "@/lib/vendors";

export const metadata: Metadata = { title: "Store · Klows" };

type Props = { params: Promise<{ id: string }> };

// Storefront: store details, rating, hours, open/closed, the menu grouped by category
// (Step 12: "Best seller" on the store's top 3), and reviews (Step 11).
export default async function StorePage({ params }: Props) {
  const { supabase } = await requireRole("customer");
  const { id } = await params;
  if (!isUuid(id)) return <StoreNotFound />;

  const [vendorRes, productsRes, hoursRes, reviewsRes, bestRes] = await Promise.all([
    supabase.rpc("get_vendor", { p_vendor_id: id }),
    supabase.from("products").select(PRODUCT_COLUMNS).eq("vendor_id", id).order("name"),
    supabase.from("operating_hours").select("day_of_week, opens, closes").eq("vendor_id", id),
    loadStoreReviews(supabase, id).then(
      (reviews) => ({ reviews, error: null }),
      (error: Error) => ({ reviews: [] as Review[], error }),
    ),
    // Step 12: the store's top 3 food (ranks only). Optional: without it, no badges.
    supabase.rpc("store_best_sellers", { p_vendor_id: id }),
  ]);
  if (bestRes.error) console.error("Loading best sellers failed:", bestRes.error.message);
  const bestSellers = bestSellerIds(bestRes.error ? [] : ((bestRes.data ?? []) as Pick<ProductRank, "product_id" | "store_rank">[]));

  if (vendorRes.error || productsRes.error || hoursRes.error || reviewsRes.error) {
    console.error(
      "Loading store failed:",
      vendorRes.error?.message ?? productsRes.error?.message ?? hoursRes.error?.message ?? reviewsRes.error?.message,
    );
    return (
      <main>
        <TopBar title="Store" fallback="/browse" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this store"
          actions={
            <Link
              href={`/store/${id}`}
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

  const row = (vendorRes.data as StoreVendor[] | null)?.[0];
  if (!row) return <StoreNotFound />;
  const vendor = numericVendor(row);
  const products = ((productsRes.data ?? []) as ProductDbRow[]).map(customerProduct);
  const hours = (hoursRes.data ?? []) as Hours[];

  const status = vendorStatus(vendor);
  const today = todayIn(vendor.timezone);
  const todayHours = hours.filter((h) => h.day_of_week === today);
  const place = [vendor.area, vendor.city].filter(Boolean).join(", ");
  const emojis = [
    ...new Set(
      [...products].sort((a, b) => Number(b.popular) - Number(a.popular)).map((p) => p.emoji),
    ),
  ].slice(0, 3);

  const groups = CATEGORIES.map((c) => ({
    category: c,
    items: products.filter((p) => p.category === c.id),
  })).filter((g) => g.items.length);

  return (
    <main>
      <TopBar title={vendor.name} fallback="/browse" />

      <div className="overflow-hidden rounded-b-card bg-surface shadow-card">
        <VendorBanner vendorId={vendor.id} emojis={emojis} dim={status !== "open"} className="h-[136px]">
          <HeartButton vendorId={vendor.id} vendorName={vendor.name} onImage className="absolute top-3 left-3" />
        </VendorBanner>
        <div className="px-4 pt-4 pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={status} />
            {vendor.vendor_type && <Pill tone="neutral">{vendor.vendor_type}</Pill>}
            {vendor.is_demo && <DemoTag />}
            <a href="#reviews" className="-my-2 inline-flex min-h-11 items-center px-1 text-[14px]">
              <RatingBadge rating={vendor} />
            </a>
          </div>
          <h1 className="mt-2.5 mb-1 text-2xl font-bold tracking-tight">{vendor.name}</h1>
          {(vendor.description || vendor.tagline) && (
            <p className="text-muted">{vendor.description || vendor.tagline}</p>
          )}

          {status !== "open" && (
            <div
              className="mt-4 flex gap-2.5 rounded-btn bg-busy-soft px-3.5 py-3 text-[13.5px] leading-snug text-busy-ink"
              role="status"
            >
              <Icon name="info" className="mt-px h-[18px] w-[18px]" />
              <span>
                {STATUS_WHY[status]}
                {status === "closed_now" && ` Today: ${hoursText(todayHours)}.`}
              </span>
            </div>
          )}

          <StoreServe vendor={vendor} hours={hours} />

          <dl className="mt-3.5 grid grid-cols-2 gap-2.5">
            <Fact label="Location">
              {place || "Nearby"}
              <span className="block text-[13px] font-medium text-muted">
                <DistanceFromMe lat={vendor.approx_lat} lng={vendor.approx_lng} />
              </span>
            </Fact>
            <Fact label="Hours today">{hoursText(todayHours)}</Fact>
            <Fact label="Ready in about">{formatMinutes(vendor.prep_minutes)}</Fact>
            <Fact label="Minimum order">
              {vendor.min_order > 0 ? formatPrice(vendor.min_order) : "None"}
            </Fact>
            <Fact label="Getting your order">
              {fulfillmentText(vendor)}
              <StoreDeliveryNote vendor={vendor} />
            </Fact>
            <Fact label="Payment">Cash only</Fact>
          </dl>

          <p className="mt-2.5 text-[12.5px] text-muted">
            The exact pickup address is shown after the vendor accepts your order.
          </p>

          <Link
            href={`/browse?view=map&focus=${vendor.id}`}
            className={buttonClass("neutral", "mt-3.5 min-h-11 px-3.5 text-sm")}
          >
            <Icon name="map" className="h-[19px] w-[19px]" />
            See on map
          </Link>
        </div>
      </div>

      <section className="mx-4 mt-6 rounded-card bg-surface p-4 shadow-card">
        <h2 className="mb-2.5 text-[17px] font-bold">Opening hours</h2>
        <dl className="grid gap-1.5 text-[14.5px]">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div key={d} className={`flex justify-between gap-3 ${d === today ? "font-bold" : ""}`}>
              <dt className={d === today ? "text-ink" : "text-muted"}>
                {DAY_NAMES[d]}
                {d === today && " (today)"}
              </dt>
              <dd className="text-right">{hoursText(hours.filter((h) => h.day_of_week === d))}</dd>
            </div>
          ))}
        </dl>
        {vendor.timezone && (
          <p className="mt-2 text-[12.5px] text-muted">Times are local to the store ({vendor.timezone}).</p>
        )}
      </section>

      {groups.length ? (
        groups.map(({ category, items }) => (
          <section key={category.id}>
            <h2 className="mt-8 mb-3 px-4 text-[17px] font-bold tracking-tight">{category.name}</h2>
            <div className="mx-4 divide-y divide-line rounded-card bg-surface shadow-card">
              {items.map((p) => (
                <ProductRow key={p.id} product={p} vendor={vendor} bestSeller={bestSellers.has(p.id)} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <EmptyState emoji="🍽️" tone={toneFor(vendor.id)} title="No food yet">
          This vendor hasn&apos;t added anything to the menu.
        </EmptyState>
      )}

      <StoreReviews reviews={reviewsRes.reviews} timeZone={vendor.timezone} storeName={vendor.name} />

      <div className="mt-6 flex justify-center px-4 pb-6">
        <ReportButton targetType="store" targetId={vendor.id} action={submitReport} label="Report this store" />
      </div>
    </main>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-btn bg-bg px-3 py-2.5">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-px text-sm leading-snug font-semibold">{children}</dd>
    </div>
  );
}

function StoreNotFound() {
  return (
    <main>
      <TopBar title="Store" fallback="/browse" />
      <EmptyState
        emoji="🏪"
        title="This store isn't available"
        actions={
          <Link
            href="/browse"
            className={buttonClass()}
          >
            Browse vendors
          </Link>
        }
      >
        It isn&apos;t on Klows right now, or the link is wrong. Find other vendors near you.
      </EmptyState>
    </main>
  );
}
