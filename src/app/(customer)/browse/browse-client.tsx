"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/customer/empty-state";
import { useCustomerLocation } from "@/components/customer/location-provider";
import { LocationNote } from "@/components/customer/location-note";
import { ProductCard } from "@/components/customer/product-card";
import { TopBar } from "@/components/customer/top-bar";
import { emojisByVendor, useNearby } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { Icon } from "@/components/icons";
import { CATEGORIES, isCategoryId } from "@/lib/categories";
import { searchNearby } from "@/lib/search";

// Leaflet touches `window`, so the map is only ever loaded in the browser.
const MapPanel = dynamic(() => import("@/components/customer/map-panel"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-[#E3EAE1] text-sm font-semibold text-ink-2">
      Loading map…
    </div>
  ),
});

const chip =
  "inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold";
const chipOff = `${chip} bg-white text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]`;
const chipOn = `${chip} bg-primary text-white`;

export function BrowseClient() {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const cat = isCategoryId(params.get("cat")) ? params.get("cat") : null;
  const isMap = params.get("view") === "map";
  const tab = params.get("tab") === "food" ? "food" : "vendors";
  const openOnly = params.get("open") === "1";
  const picking = isMap && params.get("pick") === "1";
  const focusId = params.get("focus");

  const { pinAt } = useCustomerLocation();
  const { data, error, loading, retry } = useNearby();
  const [query, setQuery] = useState(q);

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

  function clearAll() {
    setQuery("");
    setParams({ q: null, cat: null, open: null });
  }

  const results = data ? searchNearby(data.vendors, data.products, { q: query, cat, openOnly }) : null;
  const emojis = data ? emojisByVendor(data.products) : new Map<string, string[]>();
  const vendorById = new Map(data?.vendors.map((v) => [v.id, v]) ?? []);

  return (
    <main className="flex flex-1 flex-col">
      {!isMap && <TopBar title="Browse" />}

      <div className={`px-4 ${isMap ? "pt-2.5" : "pt-3.5"}`}>
        <label className="flex min-h-[50px] items-center gap-2.5 rounded-[14px] bg-white px-3.5 shadow-[inset_0_0_0_1.5px_var(--color-line)] focus-within:shadow-[inset_0_0_0_2px_var(--color-green)]">
          <Icon name="search" className="h-5 w-5 text-[#77847B]" />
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
      </div>

      <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto px-4 pt-0.5 pb-1" role="group" aria-label="Category">
        <button
          type="button"
          aria-pressed={!cat}
          onClick={() => setParams({ cat: null })}
          className={!cat ? chipOn : chipOff}
        >
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            type="button"
            key={c.id}
            aria-pressed={cat === c.id}
            onClick={() => setParams({ cat: cat === c.id ? null : c.id })}
            className={cat === c.id ? chipOn : chipOff}
          >
            <span aria-hidden="true">{c.icon}</span> {c.name}
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex items-center gap-3 px-4">
        <div className="flex max-w-[220px] flex-1 rounded-[13px] bg-[#E9ECE8] p-[3px]" role="group" aria-label="Show results as">
          {(["list", "map"] as const).map((mode) => {
            const on = mode === "map" ? isMap : !isMap;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={on}
                onClick={() => setParams({ view: mode === "map" ? "map" : null, pick: null }, true)}
                className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-sm font-bold ${
                  on ? "bg-white text-ink shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]" : "text-ink-2"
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
          aria-pressed={openOnly}
          onClick={() => setParams({ open: openOnly ? null : "1" })}
          className={`ml-auto ${openOnly ? chipOn : chipOff}`}
        >
          Open now
        </button>
      </div>

      {!isMap && <LocationNote className="mx-4 mt-3" />}

      {error && !data && (
        <div className="mx-4 mt-4 grid gap-3 rounded-[14px] bg-error-soft p-4 text-[#7F1F18]" role="alert">
          <p className="text-sm font-semibold">{error} Check your connection and try again.</p>
          <button type="button" onClick={retry} className="min-h-11 rounded-xl bg-white px-4 text-sm font-bold text-ink">
            Try again
          </button>
        </div>
      )}

      {isMap ? (
        <div className="relative mt-2.5 h-[calc(100dvh-262px-env(safe-area-inset-bottom))] min-h-[340px]">
          <MapPanel
            vendors={results?.vendors ?? []}
            emojis={emojis}
            loading={loading}
            picking={picking}
            focusId={focusId && focusId !== "search" ? focusId : null}
            onPick={(lat, lng) => {
              pinAt(lat, lng);
              setParams({ pick: null });
            }}
            onStartPick={() => setParams({ pick: "1" })}
            onCancelPick={() => setParams({ pick: null })}
            onClearSearch={clearAll}
          />
        </div>
      ) : loading ? (
        <div className="mt-3.5 grid gap-3.5 px-4" aria-busy="true">
          <p className="text-sm text-muted">Finding vendors near you…</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[210px] animate-pulse rounded-[20px] bg-white" />
          ))}
        </div>
      ) : results ? (
        <>
          <div className="mt-3 flex gap-2 px-4" role="group" aria-label="Results">
            <button
              type="button"
              aria-pressed={tab === "vendors"}
              onClick={() => setParams({ tab: null })}
              className={tab === "vendors" ? chipOn : chipOff}
            >
              Vendors <span className="font-extrabold opacity-75">{results.vendors.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={tab === "food"}
              onClick={() => setParams({ tab: "food" })}
              className={tab === "food" ? chipOn : chipOff}
            >
              Food <span className="font-extrabold opacity-75">{results.products.length}</span>
            </button>
          </div>

          {data!.vendors.length === 0 ? (
            <EmptyState emoji="🧭" title="No vendors within 10 km">
              Try sharing your location or picking another spot on the map.
            </EmptyState>
          ) : (tab === "vendors" ? results.vendors : results.products).length === 0 ? (
            <EmptyState
              emoji="🔎"
              title={`No ${tab === "vendors" ? "vendors" : "food"} match that search`}
              actions={
                <button
                  type="button"
                  onClick={clearAll}
                  className="min-h-[50px] rounded-[14px] bg-white px-5 font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
                >
                  Clear search and filters
                </button>
              }
            >
              Try a different word, or clear the filters to see everything nearby.
            </EmptyState>
          ) : tab === "vendors" ? (
            <div className="mt-3.5 grid gap-3.5 px-4">
              {results.vendors.map((v) => (
                <VendorCard key={v.id} vendor={v} emojis={emojis.get(v.id) ?? []} />
              ))}
            </div>
          ) : (
            <div className="mt-3.5 grid grid-cols-2 gap-3 px-4">
              {results.products.map((p) => (
                <ProductCard key={p.id} product={p} vendor={vendorById.get(p.vendor_id)!} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}
