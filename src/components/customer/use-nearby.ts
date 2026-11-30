"use client";

import { useCallback, useEffect, useState } from "react";
import { NEARBY_RADIUS_M } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";
import { fetchNearby, type NearbyVendor, type Product, type VendorHours } from "@/lib/vendors";
import { useCustomerLocation } from "./location-provider";

export type NearbyData = { vendors: NearbyVendor[]; products: Product[]; hours: VendorHours[] };

type Result = { key: string; data?: NearbyData; error?: string };

// Last result per location and radius, so switching tabs shows data at once (then refreshes).
const cache = new Map<string, NearbyData>();
const REFRESH_MS = 60_000;

// Vendors within radiusM of the customer's location (nearby_vendors()), with their
// products. Home (10 km), Browse and the map all use this hook. `enabled: false` waits
// (Browse waits until the saved radius is known, so it doesn't load 10 km first).
export function useNearby(radiusM: number = NEARBY_RADIUS_M, enabled = true) {
  const { location, ready: located } = useCustomerLocation();
  const ready = located && enabled;
  const key = `${location.lat},${location.lng},${radiusM}`;
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const again = () => document.visibilityState === "visible" && setTick((t) => t + 1);
    const timer = setInterval(again, REFRESH_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetchNearby(createClient(), location.lat, location.lng, radiusM).then(
      (data) => {
        cache.set(key, data);
        if (active) setResult({ key, data });
      },
      (err: unknown) => {
        console.error("Loading nearby vendors failed:", err);
        // A failed background refresh keeps the last good list on screen.
        if (active && !cache.has(key)) setResult({ key, error: "We couldn't load vendors near you." });
      },
    );
    return () => {
      active = false;
    };
  }, [ready, key, location.lat, location.lng, radiusM, attempt, tick]);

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
