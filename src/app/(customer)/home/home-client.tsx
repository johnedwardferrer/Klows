"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { BellButton } from "@/components/notifications/bell-button";
import { EmptyState } from "@/components/ui/empty-state";
import { LocationChip, useCustomerLocation } from "@/components/customer/location-provider";
import { LocationNote } from "@/components/customer/location-note";
import { ProductCard } from "@/components/customer/product-card";
import { emojisByVendor, useNearby, type NearbyData } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { useFavorites } from "@/components/customer/favorites-provider";
import { favoriteNearby } from "@/lib/favorites";
import { useServes } from "@/components/customer/use-serves";
import { WhenChip, useWhen } from "@/components/customer/when-provider";
import { Icon } from "@/components/icons";
import { CATEGORIES, TONE_CLASS } from "@/lib/categories";
import { clock, type Serve } from "@/lib/serve-time";
import type { NearbyVendor } from "@/lib/vendors";
import { ScrollRow } from "@/components/ui/scroll-row";
import {
  bestSellerIds,
  homeBestSellers,
  homeOrderAgain,
  mostLoved,
  popularNearYou,
  type FoodPick,
  type PastItem,
} from "@/lib/recommendations";
import { buttonClass } from "@/components/ui/button";

const card = "rounded-card bg-surface shadow-card";

function SectionHead({
  title,
  note,
  link,
}: {
  title: string;
  note?: string;
  link?: { href: string; label: string };
}) {
  return (
    <div className="mb-3.5 px-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[19px] font-bold tracking-tight">{title}</h2>
        {link && (
          <Link href={link.href} className="-my-1 py-3 text-sm font-semibold whitespace-nowrap text-primary">
            {link.label}
          </Link>
        )}
      </div>
      {note && <p className="-mt-0.5 text-[13.5px] text-muted">{note}</p>}
    </div>
  );
}

// A sideways row of product cards (Order again, Best sellers).
function FoodRow({ label, items, bestSellers }: { label: string; items: FoodPick[]; bestSellers: Set<string> }) {
  return (
    <ScrollRow label={label} className="snap-x gap-3.5 px-4 pt-0.5 pb-3">
      {items.map(({ product, vendor }) => (
        <ProductCard
          key={product.id}
          product={product}
          vendor={vendor}
          bestSeller={bestSellers.has(product.id)}
          className="w-[160px] flex-none snap-start"
        />
      ))}
    </ScrollRow>
  );
}

export function HomeClient({ firstName, pastItems }: { firstName: string; pastItems: PastItem[] }) {
  const { location, chooseDefault } = useCustomerLocation();
  const { data, error, loading, retry } = useNearby();

  return (
    <main>
      <header className="hero-wash border-b border-line px-4 pt-3 pb-5">
        <div className="flex items-center justify-between gap-2">
          <Brand />
          <div className="flex min-w-0 items-center gap-1">
            <LocationChip />
            <BellButton className="-mr-2" />
          </div>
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

      {data && data.vendors.length > 0 && <HomeLists data={data} pastItems={pastItems} />}
    </main>
  );
}

// Step 12 order: Can serve you, Order again, (Step 16) Your favorites, Best sellers, Most
// loved, Popular near you, Nearest to you. Each list hides when it has nothing to show. No order counts are shown.
function HomeLists({ data, pastItems }: { data: NearbyData; pastItems: PastItem[] }) {
  const { when, openPicker } = useWhen();
  const serves = useServes(data) ?? new Map<string, Serve>();
  const emojis = emojisByVendor(data.products);
  const canServe = data.vendors.filter((v) => serves.get(v.id)?.ok).slice(0, 6);
  const bestSellers = bestSellerIds(data.bestSellers);
  const again = homeOrderAgain(pastItems, data);
  const { ids: favoriteIds } = useFavorites();
  const favorites = favoriteNearby(data.vendors, favoriteIds);
  const sellers = homeBestSellers(data.bestSellers, data);
  const loved = mostLoved(data.vendors);
  const popular = popularNearYou(data.vendors, data.popular);
  const storeRow = (label: string, vendors: NearbyVendor[]) => (
    <ScrollRow label={label} className="snap-x gap-4 px-4 pt-0.5 pb-3">
      {vendors.map((v) => (
        <VendorCard
          key={v.id}
          vendor={v}
          emojis={emojis.get(v.id) ?? []}
          serve={serves.get(v.id)}
          when={when}
          className="w-[272px] flex-none snap-start"
        />
      ))}
    </ScrollRow>
  );

  return (
    <>
      <section className="mt-8">
        <SectionHead
          title={when ? `Can serve you by ${clock(when)}` : "Can serve you ASAP"}
          link={{ href: "/browse", label: "See all" }}
        />
        {canServe.length ? (
          <ScrollRow label="Can serve you" className="snap-x gap-4 px-4 pt-0.5 pb-3">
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
          </ScrollRow>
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

      {again.length > 0 && (
        <section className="mt-8" data-testid="home-again">
          <SectionHead title="Order again" note="Food from your past orders." link={{ href: "/orders", label: "Your orders" }} />
          <FoodRow label="Order again" items={again} bestSellers={bestSellers} />
        </section>
      )}

      {favorites.length > 0 && (
        <section className="mt-8" data-testid="home-favorites">
          <SectionHead
            title="Your favorites"
            note="Stores you saved with the heart."
            link={{ href: "/favorites", label: "See all" }}
          />
          {storeRow("Your favorites", favorites)}
        </section>
      )}

      {sellers.length > 0 && (
        <section className="mt-8" data-testid="home-best">
          <SectionHead
            title="Best sellers"
            note="The most ordered food near you this month."
            link={{ href: "/browse?tab=food&sort=popular", label: "See all" }}
          />
          <FoodRow label="Best sellers" items={sellers} bestSellers={bestSellers} />
        </section>
      )}

      {loved.length > 0 && (
        <section className="mt-8" data-testid="home-loved">
          <SectionHead
            title="Most loved"
            note="The best-rated stores near you."
            link={{ href: "/browse?sort=rating&stars=4", label: "See all" }}
          />
          {storeRow("Most loved", loved)}
        </section>
      )}

      {popular.length > 0 && (
        <section className="mt-8" data-testid="home-popular">
          <SectionHead
            title="Popular near you"
            note="Stores people near you order from the most."
            link={{ href: "/browse?sort=popular", label: "See all" }}
          />
          {storeRow("Popular near you", popular)}
        </section>
      )}

      <section className="mt-8">
        <SectionHead title="Nearest to you" link={{ href: "/browse?view=map", label: "Open map" }} />
        <div className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-2 xl:grid-cols-3">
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
    <div className="mt-8 grid gap-4 px-4 lg:grid-cols-2 xl:grid-cols-3" aria-busy="true">
      <p className="text-sm text-muted">Finding vendors near you…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`${card} h-[210px] animate-pulse`} />
      ))}
    </div>
  );
}
