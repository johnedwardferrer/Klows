"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { EmptyState } from "@/components/customer/empty-state";
import { LocationChip, useCustomerLocation } from "@/components/customer/location-provider";
import { LocationNote } from "@/components/customer/location-note";
import { ProductCard } from "@/components/customer/product-card";
import { emojisByVendor, useNearby } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { Icon } from "@/components/icons";
import { CATEGORIES, TONE_CLASS } from "@/lib/categories";
import { canOrder } from "@/lib/vendors";

const card = "rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]";

function SectionHead({ title, link }: { title: string; link?: { href: string; label: string } }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3 px-4">
      <h2 className="text-[19px] font-extrabold">{title}</h2>
      {link && (
        <Link href={link.href} className="py-2 text-sm font-semibold whitespace-nowrap text-primary">
          {link.label}
        </Link>
      )}
    </div>
  );
}

export function HomeClient({ firstName }: { firstName: string }) {
  const { location, chooseDefault } = useCustomerLocation();
  const { data, error, loading, retry } = useNearby();

  return (
    <main>
      <header className="relative overflow-hidden rounded-b-[28px] bg-primary px-4 pt-4 pb-[54px] text-white">
        <div className="relative z-[1] flex items-center justify-between gap-3">
          <Brand />
          <LocationChip variant="dark" />
        </div>
        <h1 className="relative z-[1] mt-[18px] mb-1.5 text-[27px] leading-tight font-extrabold">
          Hi, {firstName}! What are you craving today?
        </h1>
        <p className="relative z-[1] text-[15px] text-[#CFE4D5]">
          Home-cooked meals, merienda and street food from small sellers near you.
        </p>
      </header>

      <Link
        href="/browse?focus=search"
        className="relative z-[2] mx-4 -mt-7 flex min-h-14 items-center gap-2.5 rounded-2xl bg-white px-4 text-[15.5px] text-[#77847B] shadow-[0_10px_30px_rgba(11,59,40,.18)]"
      >
        <Icon name="search" className="h-[21px] w-[21px] text-primary" />
        Search adobo, pancit, fishball…
      </Link>

      <LocationNote className="mx-4 mt-4" />

      <section className="mt-[26px]">
        <SectionHead title="What are you craving?" />
        <div className="grid grid-cols-4 gap-2 px-4">
          {CATEGORIES.map((c) => (
            <Link
              key={c.id}
              href={`/browse?cat=${c.id}&tab=food`}
              className={`flex flex-col items-center gap-1.5 rounded-[20px] px-1 pt-[11px] pb-[9px] text-center text-xs leading-tight font-bold ${TONE_CLASS[c.tone]}`}
            >
              <span className="text-[27px] leading-none" aria-hidden="true">
                {c.icon}
              </span>
              {c.short}
            </Link>
          ))}
        </div>
      </section>

      {loading && <HomeSkeleton />}

      {error && (
        <div className="mx-4 mt-6 grid gap-3 rounded-[14px] bg-error-soft p-4 text-[#7F1F18]" role="alert">
          <p className="text-sm font-semibold">{error} Check your connection and try again.</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-11 rounded-xl bg-white px-4 text-sm font-bold text-ink"
          >
            Try again
          </button>
        </div>
      )}

      {data && data.vendors.length === 0 && (
        <EmptyState
          emoji="🧭"
          title="No vendors within 10 km"
          actions={
            <>
              <Link
                href="/browse?view=map&pick=1"
                className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 font-bold text-ink"
              >
                Pick a spot on the map
              </Link>
              {location.source !== "default" && (
                <button
                  type="button"
                  onClick={chooseDefault}
                  className="min-h-[50px] rounded-[14px] bg-white px-5 font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
                >
                  Use default location
                </button>
              )}
            </>
          }
        >
          No Klows vendor is within 10 km of{" "}
          {location.source === "default" ? location.label : location.label.toLowerCase()} yet. Try another spot.
        </EmptyState>
      )}

      {data && data.vendors.length > 0 && <HomeLists data={data} />}
    </main>
  );
}

function HomeLists({ data }: { data: NonNullable<ReturnType<typeof useNearby>["data"]> }) {
  const emojis = emojisByVendor(data.products);
  const vendorById = new Map(data.vendors.map((v) => [v.id, v]));
  const openNow = data.vendors.filter(canOrder).slice(0, 6);
  const popular = data.products
    .filter((p) => p.popular)
    .map((p) => ({ p, v: vendorById.get(p.vendor_id)! }))
    .sort(
      (a, b) =>
        Number(b.p.is_available && canOrder(b.v)) - Number(a.p.is_available && canOrder(a.v)) ||
        a.v.distance_m - b.v.distance_m,
    )
    .slice(0, 6);

  return (
    <>
      <section className="mt-[26px]">
        <SectionHead title="Open now near you" link={{ href: "/browse?open=1", label: "See all" }} />
        {openNow.length ? (
          <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-4 pt-0.5 pb-2.5">
            {openNow.map((v) => (
              <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} className="w-[272px] flex-none snap-start" />
            ))}
          </div>
        ) : (
          <div className="px-4">
            <p className={`${card} p-4 text-sm text-ink-2`}>
              No vendor near you is taking orders right now. Check the list below for their hours.
            </p>
          </div>
        )}
      </section>

      {popular.length > 0 && (
        <section className="mt-[26px]">
          <SectionHead title="Popular food" link={{ href: "/browse?tab=food", label: "All food" }} />
          <div className="grid grid-cols-2 gap-3 px-4">
            {popular.map(({ p, v }) => (
              <ProductCard key={p.id} product={p} vendor={v} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-[26px]">
        <SectionHead title="Nearest to you" link={{ href: "/browse?view=map", label: "Open map" }} />
        <div className="grid gap-3.5 px-4">
          {data.vendors.slice(0, 6).map((v) => (
            <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} />
          ))}
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 px-4">
          <Link
            href="/browse"
            className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-white px-3 font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
          >
            All {data.vendors.length} vendors
          </Link>
          <Link
            href="/browse?view=map"
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] bg-primary px-3 font-bold text-white"
          >
            <Icon name="map" className="h-[19px] w-[19px]" />
            Map
          </Link>
        </div>
      </section>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div className="mt-[26px] grid gap-3.5 px-4" aria-busy="true">
      <p className="text-sm text-muted">Finding vendors near you…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`${card} h-[210px] animate-pulse`} />
      ))}
    </div>
  );
}
