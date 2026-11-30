import type { Metadata } from "next";
import Link from "next/link";
import { DistanceFromMe } from "@/components/customer/distance-from-me";
import { EmptyState } from "@/components/customer/empty-state";
import { ProductRow } from "@/components/customer/product-card";
import { Pill, StatusPill } from "@/components/customer/status-pill";
import { TopBar } from "@/components/customer/top-bar";
import { VendorBanner } from "@/components/customer/vendor-card";
import { Icon } from "@/components/icons";
import { requireRole } from "@/lib/auth/require-role";
import { CATEGORIES, toneFor } from "@/lib/categories";
import { formatMinutes, formatPrice } from "@/lib/format";
import {
  DAY_NAMES,
  PRODUCT_COLUMNS,
  STATUS_WHY,
  fulfillmentText,
  hoursText,
  isUuid,
  numericProduct,
  numericVendor,
  todayIn,
  vendorStatus,
  type Hours,
  type Product,
  type StoreVendor,
} from "@/lib/vendors";

export const metadata: Metadata = { title: "Store · Klows" };

type Props = { params: Promise<{ id: string }> };

// Storefront: store details, hours, open/closed, and the menu grouped by category.
export default async function StorePage({ params }: Props) {
  const { supabase } = await requireRole("customer");
  const { id } = await params;
  if (!isUuid(id)) return <StoreNotFound />;

  const [vendorRes, productsRes, hoursRes] = await Promise.all([
    supabase.rpc("get_vendor", { p_vendor_id: id }),
    supabase.from("products").select(PRODUCT_COLUMNS).eq("vendor_id", id).order("name"),
    supabase.from("operating_hours").select("day_of_week, opens, closes").eq("vendor_id", id),
  ]);

  if (vendorRes.error || productsRes.error || hoursRes.error) {
    console.error(
      "Loading store failed:",
      vendorRes.error?.message ?? productsRes.error?.message ?? hoursRes.error?.message,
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

  const row = (vendorRes.data as StoreVendor[] | null)?.[0];
  if (!row) return <StoreNotFound />;
  const vendor = numericVendor(row);
  const products = ((productsRes.data ?? []) as Product[]).map(numericProduct);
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

      <div className="overflow-hidden rounded-b-[28px] bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]">
        <VendorBanner vendorId={vendor.id} emojis={emojis} dim={status !== "open"} className="h-[136px]" />
        <div className="px-4 pt-3.5 pb-[18px]">
          <div className="flex flex-wrap gap-2">
            <StatusPill status={status} />
            {vendor.vendor_type && <Pill tone="grey">{vendor.vendor_type}</Pill>}
          </div>
          <h1 className="mt-2 mb-1 text-2xl font-extrabold">{vendor.name}</h1>
          {(vendor.description || vendor.tagline) && (
            <p className="text-ink-2">{vendor.description || vendor.tagline}</p>
          )}

          {status !== "open" && (
            <div
              className="mt-3.5 flex gap-2.5 rounded-[14px] bg-[#FFEBC2] px-3.5 py-3 text-[13.5px] leading-snug text-[#6B4000]"
              role="status"
            >
              <Icon name="info" className="mt-px h-[18px] w-[18px]" />
              <span>
                {STATUS_WHY[status]}
                {status === "closed_now" && ` Today: ${hoursText(todayHours)}.`}
              </span>
            </div>
          )}

          <dl className="mt-3.5 grid grid-cols-2 gap-2.5">
            <Fact label="Location">
              {place || "Nearby"}
              <span className="block text-[13px] font-semibold text-ink-2">
                <DistanceFromMe lat={vendor.approx_lat} lng={vendor.approx_lng} />
              </span>
            </Fact>
            <Fact label="Hours today">{hoursText(todayHours)}</Fact>
            <Fact label="Ready in about">{formatMinutes(vendor.prep_minutes)}</Fact>
            <Fact label="Minimum order">
              {vendor.min_order > 0 ? formatPrice(vendor.min_order) : "None"}
            </Fact>
            <Fact label="Getting your order">{fulfillmentText(vendor)}</Fact>
            <Fact label="Payment">Cash only</Fact>
          </dl>

          <p className="mt-2.5 text-[12.5px] text-[#77847B]">
            The exact pickup address is shown after the vendor accepts your order.
          </p>

          <Link
            href={`/browse?view=map&focus=${vendor.id}`}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#E9ECE8] px-3.5 text-sm font-bold"
          >
            <Icon name="map" className="h-[19px] w-[19px]" />
            See on map
          </Link>
        </div>
      </div>

      <section className="mx-4 mt-4 rounded-[20px] bg-white p-4 shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]">
        <h2 className="mb-2.5 text-[17px] font-extrabold">Opening hours</h2>
        <dl className="grid gap-1.5 text-[14.5px]">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div key={d} className={`flex justify-between gap-3 ${d === today ? "font-bold" : ""}`}>
              <dt className={d === today ? "text-ink" : "text-ink-2"}>
                {DAY_NAMES[d]}
                {d === today && " (today)"}
              </dt>
              <dd className="text-right">{hoursText(hours.filter((h) => h.day_of_week === d))}</dd>
            </div>
          ))}
        </dl>
        {vendor.timezone && (
          <p className="mt-2 text-[12.5px] text-[#77847B]">Times are local to the store ({vendor.timezone}).</p>
        )}
      </section>

      {groups.length ? (
        groups.map(({ category, items }) => (
          <section key={category.id}>
            <h2 className="mt-[22px] mb-2.5 px-4 text-[17px] font-extrabold">{category.name}</h2>
            <div className="mx-4 divide-y divide-line rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]">
              {items.map((p) => (
                <ProductRow key={p.id} product={p} vendor={vendor} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <EmptyState emoji="🍽️" tone={toneFor(vendor.id)} title="No food yet">
          This vendor hasn&apos;t added anything to the menu.
        </EmptyState>
      )}
    </main>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[14px] bg-bg px-3 py-2.5">
      <dt className="text-xs font-semibold text-[#77847B]">{label}</dt>
      <dd className="mt-px text-sm leading-snug font-bold">{children}</dd>
    </div>
  );
}

function StoreNotFound() {
  return (
    <main>
      <TopBar title="Store" fallback="/browse" />
      <EmptyState
        emoji="🏪"
        title="This store isn't on Klows"
        actions={
          <Link
            href="/browse"
            className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 font-bold text-ink"
          >
            Browse vendors
          </Link>
        }
      >
        It may have been removed, or the link is wrong.
      </EmptyState>
    </main>
  );
}
