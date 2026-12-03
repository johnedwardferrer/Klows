"use client";

import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { useCustomerLocation } from "@/components/customer/location-provider";
import { LocationNote } from "@/components/customer/location-note";
import { ProductCard } from "@/components/customer/product-card";
import { bestSellerIds, popularity } from "@/lib/recommendations";
import { TopBar } from "@/components/ui/top-bar";
import { emojisByVendor, useNearby } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { useServes } from "@/components/customer/use-serves";
import { WhenChip, useWhen } from "@/components/customer/when-provider";
import { FilterSheet } from "@/components/customer/filter-sheet";
import { useBrowsePrefs } from "@/components/customer/use-browse-prefs";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ScrollRow } from "@/components/ui/scroll-row";
import {
  DEFAULT_FILTERS,
  DEFAULT_KM,
  activeFilterCount,
  applyFilters,
  budgetLabel,
  filtersToParams,
  nextRadius,
  parseFilters,
  resultsLine,
  type BrowseFilters,
} from "@/lib/browse-filters";
import { saveBrowsePrefs } from "@/lib/browse-prefs";
import { CATEGORIES, isCategoryId } from "@/lib/categories";
import { formatPrice } from "@/lib/format";
import { searchNearby } from "@/lib/search";
import { clock } from "@/lib/serve-time";

// Leaflet touches `window`, so the map is only ever loaded in the browser.
const MapPanel = dynamic(() => import("@/components/customer/map-panel"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-line text-sm font-semibold text-muted">
      Loading map…
    </div>
  ),
});

// Filters live in the URL (so links from Home and the Back button work). Updating it
// with the History API changes useSearchParams without reloading the page.
function setParams(changes: Record<string, string | null>, push = false) {
  const next = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === "") next.delete(k);
    else next.set(k, v);
  }
  const qs = next.toString();
  const url = qs ? `/browse?${qs}` : "/browse";
  if (push) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export function BrowseClient() {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const cat = isCategoryId(params.get("cat")) ? params.get("cat") : null;
  const isMap = params.get("view") === "map";
  const tab = params.get("tab") === "food" ? "food" : "vendors";
  const filters = parseFilters(params);
  const picking = isMap && params.get("pick") === "1";
  // Step 16: checkout's "Pick on map" (set the delivery spot) comes back to checkout after
  // the pin is set or picking is cancelled. Only this one known page, never a URL from outside.
  const backToCheckout = picking && params.get("back") === "checkout";
  const router = useRouter();
  const focusId = params.get("focus");

  const { pinAt } = useCustomerLocation();
  const prefs = useBrowsePrefs();
  const [synced, setSynced] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { data, error, loading, retry } = useNearby(filters.km * 1000, synced);
  const { when, openPicker } = useWhen();
  const serves = useServes(data, filters.delivery);
  const [query, setQuery] = useState(q);

  // First visit: fill in the remembered radius and budget when the URL doesn't say. Only
  // once, so every later page in the history keeps its own filters (Back works).
  useEffect(() => {
    if (synced || prefs === undefined) return;
    const now = new URLSearchParams(window.location.search);
    const fill: Record<string, string> = {};
    if (!now.has("km") && prefs.km !== null && prefs.km !== DEFAULT_KM) fill.km = String(prefs.km);
    if (!now.has("max") && prefs.max !== null) fill.max = String(prefs.max);
    // One transition with the URL update, so no render sees synced = true with the old URL.
    startTransition(() => {
      if (Object.keys(fill).length) setParams(fill);
      setSynced(true);
    });
  }, [prefs, synced]);

  // Back / Forward: remember the radius and budget now on screen.
  useEffect(() => {
    const onPop = () => {
      const f = parseFilters(new URLSearchParams(window.location.search));
      saveBrowsePrefs({ km: f.km, max: f.max });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Apply / Reset / "Search within 5 km": a new history entry; remember radius and budget.
  function changeFilters(next: BrowseFilters, extra: Record<string, string | null> = {}) {
    saveBrowsePrefs({ km: next.km, max: next.max });
    setParams({ ...filtersToParams(next), ...extra }, true);
  }

  function clearAll() {
    setQuery("");
    changeFilters(DEFAULT_FILTERS, { q: null, cat: null });
  }

  const wider = nextRadius(filters.km);
  const widen = wider ? () => changeFilters({ ...filters, km: wider }) : undefined;
  const filterCount = activeFilterCount(filters);

  const results = data
    ? applyFilters(
        searchNearby(data.vendors, data.products, { q: query, cat, openOnly: false }),
        data.products,
        filters,
        cat,
        serves,
        popularity(data.bestSellers, data.popular),
      )
    : null;
  const bestSellers = bestSellerIds(data?.bestSellers ?? []);
  const emojis = data ? emojisByVendor(data.products) : new Map<string, string[]>();
  const vendorById = new Map(data?.vendors.map((v) => [v.id, v]) ?? []);
  const summary = results ? resultsLine(results.vendors.length, filters) : "";

  return (
    <main className="flex flex-1 flex-col">
      {!isMap && <TopBar title="Browse" end={<WhenChip />} bell />}

      <div className={`flex items-center gap-2 px-4 ${isMap ? "pt-2.5" : "pt-4"}`}>
        <label className="flex min-h-[50px] min-w-0 flex-1 items-center gap-2.5 rounded-btn bg-surface px-3.5 shadow-card ring-[1.5px] ring-line ring-inset focus-within:ring-2 focus-within:ring-primary">
          <Icon name="search" className="h-5 w-5 text-muted" />
          <span className="sr-only">Search vendors and food</span>
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Search vendors or food"
            autoFocus={params.get("focus") === "search"}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setParams({ q: e.target.value.trim() || null });
            }}
            className="min-h-[46px] min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setParams({ q: null });
              }}
              className="-mr-2.5 grid h-11 w-11 place-items-center rounded-full"
            >
              <Icon name="x" />
            </button>
          )}
        </label>
        {/* The list shows this in the top bar; the map has no top bar. */}
        {isMap && <WhenChip />}
      </div>

      {/* One row that scrolls sideways, with faded edges where there's more to swipe. The
          spacer keeps the last chip clear of the edge (some browsers drop the end padding). */}
      <ScrollRow label="Category" className="mt-3 gap-2 py-0.5 pl-4">
        <Chip on={!cat} onClick={() => setParams({ cat: null })}>
          All
        </Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c.id} on={cat === c.id} onClick={() => setParams({ cat: cat === c.id ? null : c.id })}>
            <span aria-hidden="true">{c.icon}</span> {c.name}
          </Chip>
        ))}
        <span className="w-2 flex-none" aria-hidden="true" />
      </ScrollRow>

      <div className="mt-3 flex items-center gap-3 px-4">
        <div className="flex max-w-[220px] flex-1 rounded-btn bg-line p-[3px]" role="group" aria-label="Show results as">
          {(["list", "map"] as const).map((mode) => {
            const on = mode === "map" ? isMap : !isMap;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={on}
                onClick={() => setParams({ view: mode === "map" ? "map" : null, pick: null }, true)}
                className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[9px] text-sm font-bold ${
                  on ? "bg-surface text-ink shadow-card" : "text-muted"
                }`}
              >
                <Icon name={mode} className="h-[17px] w-[17px]" />
                {mode === "map" ? "Map" : "List"}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"}
          className={`ml-auto inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap ${
            filterCount ? "bg-primary-soft text-primary ring-[1.5px] ring-primary ring-inset" : "bg-surface text-ink ring-1 ring-line ring-inset"
          }`}
        >
          <Icon name="sliders" className="h-[17px] w-[17px]" />
          Filters
          {filterCount > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-white">
              {filterCount}
            </span>
          )}
        </button>
      </div>

      {!isMap && <LocationNote className="mx-4 mt-3" />}

      {error && !data && (
        <div className="mx-4 mt-5 grid gap-3 rounded-card bg-error-soft p-4 text-error-ink" role="alert">
          <p className="text-sm font-semibold">{error} Check your connection and try again.</p>
          <button type="button" onClick={retry} className="min-h-11 rounded-btn bg-surface px-4 text-sm font-bold text-ink">
            Try again
          </button>
        </div>
      )}

      {isMap ? (
        <div className="relative mt-2.5 h-[calc(100dvh-262px-env(safe-area-inset-bottom))] min-h-[340px]">
          <MapPanel
            vendors={results ? [...results.vendors, ...results.cantServe] : []}
            serves={serves}
            when={when}
            emojis={emojis}
            loading={loading}
            radiusKm={filters.km}
            summary={summary}
            widerKm={wider}
            onWiden={widen}
            picking={picking}
            focusId={focusId && focusId !== "search" ? focusId : null}
            onPick={(lat, lng) => {
              pinAt(lat, lng);
              if (backToCheckout) router.back();
              else setParams({ pick: null });
            }}
            onStartPick={() => setParams({ pick: "1" })}
            onCancelPick={() => (backToCheckout ? router.back() : setParams({ pick: null, back: null }))}
            pickPrompt={backToCheckout ? "Tap where your order should go" : undefined}
            onClearSearch={clearAll}
          />
        </div>
      ) : loading ? (
        <div className="mt-5 grid gap-4 px-4 lg:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          <p className="text-sm text-muted">Finding vendors within {filters.km} km…</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[210px] animate-pulse rounded-card bg-surface shadow-card" />
          ))}
        </div>
      ) : results ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4">
            <p className="text-sm font-semibold text-muted" role="status">
              {resultsLine(results.vendors.length, { km: filters.km, max: null })}
            </p>
            {filters.max !== null && (
              <button
                type="button"
                onClick={() => changeFilters({ ...filters, max: null })}
                aria-label={`${budgetLabel(filters.max)}. Remove budget`}
                className="-my-1 inline-flex min-h-11 items-center gap-1 rounded-full bg-primary-soft py-1 pr-1.5 pl-3 text-[13px] font-semibold whitespace-nowrap text-primary"
              >
                {budgetLabel(filters.max)}
                <Icon name="x" className="h-4 w-4" />
              </button>
            )}
            {filters.stars4 && (
              <button
                type="button"
                onClick={() => changeFilters({ ...filters, stars4: false })}
                aria-label="4 stars and up. Remove this filter"
                className="-my-1 inline-flex min-h-11 items-center gap-1 rounded-full bg-primary-soft py-1 pr-1.5 pl-3 text-[13px] font-semibold whitespace-nowrap text-primary"
              >
                4 stars and up
                <Icon name="x" className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="mt-2.5 flex gap-2 px-4" role="group" aria-label="Results">
            <Chip on={tab === "vendors"} check={false} onClick={() => setParams({ tab: null })}>
              Vendors <span className="font-bold opacity-70">{results.vendors.length}</span>
            </Chip>
            <Chip on={tab === "food"} check={false} onClick={() => setParams({ tab: "food" })}>
              Food <span className="font-bold opacity-70">{results.products.length}</span>
            </Chip>
          </div>

          {data!.vendors.length === 0 ? (
            <EmptyState
              emoji="🧭"
              title={`No vendors within ${filters.km} km`}
              actions={
                widen && (
                  <button type="button" onClick={widen} className={buttonClass()}>
                    Search within {wider} km
                  </button>
                )
              }
            >
              {widen
                ? `Try a bigger distance, share your location, or pick another spot on the map.`
                : `Try sharing your location or picking another spot on the map.`}
            </EmptyState>
          ) : results.vendors.length === 0 && results.cantServe.length > 0 ? (
            <EmptyState
              emoji="⏰"
              title={when ? `No store can have it ready by ${clock(when)}` : "No store can make it ASAP"}
              actions={
                <button type="button" onClick={openPicker} className={buttonClass()}>
                  Change time
                </button>
              }
            >
              See why below, or pick another time.
            </EmptyState>
          ) : (tab === "vendors" ? results.vendors : results.products).length === 0 ? (
            <EmptyState
              emoji="🔎"
              title={`No ${tab === "vendors" ? "vendors" : "food"} match`}
              actions={
                <>
                  {widen && (
                    <button type="button" onClick={widen} className={buttonClass()}>
                      Search within {wider} km
                    </button>
                  )}
                  <button type="button" onClick={clearAll} className={buttonClass("secondary")}>
                    Clear search and filters
                  </button>
                </>
              }
            >
              {filters.max !== null
                ? `Nothing nearby fits a ${formatPrice(filters.max)} budget with these filters. `
                : ""}
              {widen ? "Try a bigger distance, a different word, or clear the filters." : "Try a different word, or clear the filters to see everything nearby."}
            </EmptyState>
          ) : tab === "vendors" ? (
            <div className="mt-4 grid gap-4 px-4 lg:grid-cols-2 xl:grid-cols-3">
              {results.vendors.map((v) => (
                <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} serve={serves?.get(v.id)} when={when} />
              ))}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3.5 px-4 lg:grid-cols-3 xl:grid-cols-4">
              {results.products.map((p) => (
                <ProductCard key={p.id} product={p} vendor={vendorById.get(p.vendor_id)!} bestSeller={bestSellers.has(p.id)} />
              ))}
            </div>
          )}

          {results.cantServe.length > 0 && (
            <section className="mt-8 px-4" aria-labelledby="cant-serve" data-testid="cant-serve">
              <h2 id="cant-serve" className="text-[17px] font-bold tracking-tight">
                Can&apos;t serve at that time{" "}
                <span className="font-semibold text-muted">({results.cantServe.length})</span>
              </h2>
              <p className="mt-0.5 mb-3 text-[13px] text-muted">
                {when ? `They can't have your order ready by ${clock(when)}.` : "They can't make your order right now."}{" "}
                <button type="button" onClick={openPicker} className="-my-3 inline-block py-3 font-semibold text-primary">
                  Change time
                </button>
              </p>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {results.cantServe.map((v) => (
                  <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} serve={serves?.get(v.id)} when={when} />
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}

      {sheetOpen && (
        <FilterSheet
          filters={filters}
          onClose={() => setSheetOpen(false)}
          onApply={(next) => {
            setSheetOpen(false);
            changeFilters(next);
          }}
        />
      )}
    </main>
  );
}
