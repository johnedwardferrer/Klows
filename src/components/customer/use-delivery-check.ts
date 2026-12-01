"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCustomerLocation } from "./location-provider";

export type DeliveryCheck =
  // Not asked (the store doesn't deliver, or the location isn't read yet) or still loading.
  | { state: "idle" | "loading" }
  | { state: "ready"; delivers: boolean }
  | { state: "error"; retry: () => void };

// Does this store deliver to the customer's chosen location? Asks delivery_check() (the
// same rule as place_order()) from the browser, because only the browser knows the
// location. Asks again when the location changes. Used by the storefront and checkout.
export function useDeliveryCheck(vendorId: string | null, offersDelivery: boolean): DeliveryCheck {
  const { location, ready } = useCustomerLocation();
  const [result, setResult] = useState<{ key: string; delivers: boolean } | { key: string; error: true } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${vendorId}|${location.lat}|${location.lng}|${attempt}`;
  const active = Boolean(vendorId && offersDelivery && ready);

  useEffect(() => {
    if (!active || !vendorId) return;
    let stale = false;
    createClient()
      .rpc("delivery_check", { p_vendor_id: vendorId, lat: location.lat, lng: location.lng })
      .then(({ data, error }) => {
        if (stale) return;
        if (error) {
          console.error("Checking the delivery area failed:", error.message);
          setResult({ key, error: true });
          return;
        }
        setResult({ key, delivers: data === true });
      });
    return () => {
      stale = true;
    };
  }, [active, vendorId, location.lat, location.lng, key]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  if (!active) return { state: "idle" };
  if (!result || result.key !== key) return { state: "loading" };
  if ("error" in result) return { state: "error", retry };
  return { state: "ready", delivers: result.delivers };
}
