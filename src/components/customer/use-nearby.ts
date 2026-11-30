"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchNearby, type NearbyVendor, type Product } from "@/lib/vendors";
import { useCustomerLocation } from "./location-provider";

export type NearbyData = { vendors: NearbyVendor[]; products: Product[] };

type Result = { key: string; data?: NearbyData; error?: string };

// Last result per location, so switching tabs shows data at once (then refreshes).
const cache = new Map<string, NearbyData>();

// Vendors within 10 km of the customer's location (nearby_vendors()), with their
// products. Home, Browse and the map all use this hook, so they always agree.
export function useNearby() {
  const { location, ready } = useCustomerLocation();
  const key = `${location.lat},${location.lng}`;
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetchNearby(createClient(), location.lat, location.lng).then(
      (data) => {
        cache.set(key, data);
        if (active) setResult({ key, data });
      },
      (err: unknown) => {
        console.error("Loading nearby vendors failed:", err);
        if (active) setResult({ key, error: "We couldn't load vendors near you." });
      },
    );
    return () => {
      active = false;
    };
  }, [ready, key, location.lat, location.lng, attempt]);

  const current = result?.key === key ? result : null;
  const data = current?.data ?? cache.get(key);
  const error = !data && current?.error ? current.error : null;
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  return { data, error, loading: !data && !error, retry };
}

// Up to three food emojis for each vendor's banner and map marker (popular first).
export function emojisByVendor(products: Product[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const sorted = [...products].sort((a, b) => Number(b.popular) - Number(a.popular));
  for (const p of sorted) {
    const list = map.get(p.vendor_id) ?? [];
    if (list.length < 3 && !list.includes(p.emoji)) list.push(p.emoji);
    map.set(p.vendor_id, list);
  }
  return map;
}
