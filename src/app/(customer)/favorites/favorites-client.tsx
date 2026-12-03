"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFavorites } from "@/components/customer/favorites-provider";
import { useCustomerLocation } from "@/components/customer/location-provider";
import { emojisByVendor } from "@/components/customer/use-nearby";
import { VendorCard } from "@/components/customer/vendor-card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { loadFavoriteStores } from "@/lib/favorites";
import { createClient } from "@/lib/supabase/client";
import type { NearbyVendor, Product } from "@/lib/vendors";

type Loaded = { key: string; vendors: NearbyVendor[]; emojis: Map<string, string[]> } | { key: string; error: true };

// Account > Favorites (Step 16): every saved store at any distance (my_favorites()),
// newest first. Unsaving a store with its heart takes it off this list.
export function FavoritesClient() {
  const { ids } = useFavorites();
  const { location, ready } = useCustomerLocation();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${location.lat},${location.lng},${attempt}`;

  useEffect(() => {
    if (!ready) return;
    let stale = false;
    const supabase = createClient();
    loadFavoriteStores(supabase, location.lat, location.lng)
      .then(async (vendors) => {
        // Food emojis for the banners only; without them the cards still show.
        const res = vendors.length
          ? await supabase.from("products").select("vendor_id, emoji, popular").in("vendor_id", vendors.map((v) => v.id))
          : { data: [], error: null };
        if (res.error) console.error("Loading favorite store food failed:", res.error.message);
        return { vendors, emojis: emojisByVendor((res.data ?? []) as Product[]) };
      })
      .then(
        (r) => !stale && setLoaded({ key, ...r }),
        (err: Error) => {
          console.error("Loading favorites failed:", err.message);
          if (!stale) setLoaded({ key, error: true });
        },
      );
    return () => {
      stale = true;
    };
  }, [ready, key, location.lat, location.lng]);

  const current = loaded?.key === key ? loaded : null;
  const saved = new Set(ids);

  return (
    <main>
      <TopBar title="Favorites" fallback="/account" />
      {!current ? (
        <div className="grid grid-cols-1 gap-4 px-4 pt-4 lg:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          <p className="text-sm text-muted">Loading your favorites…</p>
          <div className="h-[220px] animate-pulse rounded-card bg-surface shadow-card" />
          <div className="h-[220px] animate-pulse rounded-card bg-surface shadow-card" />
        </div>
      ) : "error" in current ? (
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your favorites"
          actions={
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className={buttonClass()}>
              Try again
            </button>
          }
        >
          Check your connection and try again.
        </EmptyState>
      ) : current.vendors.filter((v) => saved.has(v.id)).length === 0 ? (
        <EmptyState
          emoji="💜"
          tone="yellow"
          title="No favorites yet"
          actions={
            <Link href="/browse" className={buttonClass()}>
              Browse vendors
            </Link>
          }
        >
          Tap the heart on a store to save it here.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6 lg:grid-cols-2 xl:grid-cols-3" data-testid="favorites-list">
          {current.vendors
            .filter((v) => saved.has(v.id))
            .map((v) => (
              <VendorCard key={v.id} vendor={v} emojis={current.emojis.get(v.id) ?? []} />
            ))}
        </div>
      )}
    </main>
  );
}
