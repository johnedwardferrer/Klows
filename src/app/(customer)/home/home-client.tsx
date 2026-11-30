"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { EmptyState } from "@/components/ui/empty-state";
import { LocationChip, useCustomerLocation } from "@/components/customer/location-provider";
import { LocationNote } from "@/components/customer/location-note";
import { ProductCard } from "@/components/customer/product-card";
import { emojisByVendor, useNearby } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { useServes } from "@/components/customer/use-serves";
import { WhenChip, useWhen } from "@/components/customer/when-provider";
import { Icon } from "@/components/icons";
import { CATEGORIES, TONE_CLASS } from "@/lib/categories";
import { clock, type Serve } from "@/lib/serve-time";
import { canOrder } from "@/lib/vendors";
import { buttonClass } from "@/components/ui/button";

const card = "rounded-card bg-surface shadow-card";

function SectionHead({ title, link }: { title: string; link?: { href: string; label: string } }) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between gap-3 px-4">
      <h2 className="text-[19px] font-bold tracking-tight">{title}</h2>
      {link && (
        <Link href={link.href} className="-my-1 py-3 text-sm font-semibold whitespace-nowrap text-primary">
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
      <header className="border-b border-line bg-surface px-4 pt-3 pb-5">
        <div className="flex items-center justify-between gap-3">
          <Brand />
          <LocationChip />
        </div>
        <h1 className="mt-5 text-[26px] leading-tight font-bold tracking-tight">
          Hi, {firstName}! What are you craving today?
        </h1>
        <p className="mt-1.5 text-[15px] text-muted">
          Home-cooked meals, merienda and street food from small sellers near you.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-sm font-semibold text-muted">I want it</span>
          <WhenChip />
        </div>
        <Link
          href="/browse?focus=search"
          className="mt-4 flex min-h-[52px] items-center gap-2.5 rounded-btn bg-bg px-4 text-[15.5px] text-muted ring-[1.5px] ring-line ring-inset"
        >
          <Icon name="search" className="h-[21px] w-[21px] text-primary" />
          Search adobo, pancit, fishball…
        </Link>
      </header>

      <LocationNote className="mx-4 mt-5" />

      <section className="mt-8">
        <SectionHead title="What are you craving?" />
        <div className="grid grid-cols-4 gap-2 px-4">
          {CATEGORIES.map((c) => (
            <Link
              key={c.id}
              href={`/browse?cat=${c.id}&tab=food`}
              className={`flex flex-col items-center gap-1.5 rounded-card px-1 pt-3 pb-2.5 text-center text-xs leading-tight font-semibold ${TONE_CLASS[c.tone]}`}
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
        <div className="mx-4 mt-8 grid gap-3 rounded-card bg-error-soft p-4 text-error-ink" role="alert">
          <p className="text-sm font-semibold">{error} Check your connection and try again.</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-11 rounded-btn bg-surface px-4 text-sm font-bold text-ink"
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
                className={buttonClass()}
              >
                Pick a spot on the map
              </Link>
              {location.source !== "default" && (
                <button type="button" onClick={chooseDefault} className={buttonClass("secondary")}>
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
  const { when, openPicker } = useWhen();
  const serves = useServes(data) ?? new Map<string, Serve>();
  const emojis = emojisByVendor(data.products);
  const vendorById = new Map(data.vendors.map((v) => [v.id, v]));
  const canServe = data.vendors.filter((v) => serves.get(v.id)?.ok).slice(0, 6);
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
      <section className="mt-8">
        <SectionHead
          title={when ? `Can serve you by ${clock(when)}` : "Can serve you ASAP"}
          link={{ href: "/browse", label: "See all" }}
        />
        {canServe.length ? (
          <div className="no-scrollbar flex snap-x gap-4 overflow-x-auto px-4 pt-0.5 pb-3">
            {canServe.map((v) => (
              <VendorCard
                key={v.id}
                vendor={v}
                emojis={emojis.get(v.id) ?? []}
                serve={serves.get(v.id)}
                when={when}
                className="w-[272px] flex-none snap-start"
              />
            ))}
          </div>
        ) : (
          <div className="px-4">
            <div className={`${card} grid gap-3 p-4 text-sm text-muted`}>
              <p>
                {when
                  ? `No vendor near you can have an order ready by ${clock(when)}. Try another time, or check the list below for their hours.`
                  : "No vendor near you can take an order right now. Pick a later time, or check the list below for their hours."}
              </p>
              <button type="button" onClick={openPicker} className={buttonClass("secondary", "min-h-11 text-sm")}>
                Change time
              </button>
            </div>
          </div>
        )}
      </section>

      {popular.length > 0 && (
        <section className="mt-8">
          <SectionHead title="Popular food" link={{ href: "/browse?tab=food", label: "All food" }} />
          <div className="grid grid-cols-2 gap-3.5 px-4">
            {popular.map(({ p, v }) => (
              <ProductCard key={p.id} product={p} vendor={v} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-8">
        <SectionHead title="Nearest to you" link={{ href: "/browse?view=map", label: "Open map" }} />
        <div className="grid gap-4 px-4">
          {data.vendors.slice(0, 6).map((v) => (
            <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} serve={serves.get(v.id)} when={when} />
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 px-4">
          <Link href="/browse" className={buttonClass("secondary", "px-3")}>
            All {data.vendors.length} vendors
          </Link>
          <Link href="/browse?view=map" className={buttonClass("primary", "px-3")}>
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
    <div className="mt-8 grid gap-4 px-4" aria-busy="true">
      <p className="text-sm text-muted">Finding vendors near you…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`${card} h-[210px] animate-pulse`} />
      ))}
    </div>
  );
}
