"use client";

import { useMemo } from "react";
import { serveAll, type Serve } from "@/lib/serve-time";
import { hoursByVendor } from "@/lib/vendors";
import type { NearbyData } from "./use-nearby";
import { useWhen } from "./when-provider";

// For each nearby store: can it have the order ready by the customer's chosen time (ASAP or
// later today), and when? Recomputed when the choice changes and as the clock moves.
// `deliveryFilter`: Browse's "Offers delivery" filter is on, so use delivery timing.
export function useServes(data: NearbyData | undefined, deliveryFilter = false): Map<string, Serve> | undefined {
  const { when, now } = useWhen();
  return useMemo(
    () => (data ? serveAll(data.vendors, hoursByVendor(data.hours), when, deliveryFilter, now) : undefined),
    [data, when, now, deliveryFilter],
  );
}
