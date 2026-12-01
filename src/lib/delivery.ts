// Delivery area (Step 16): pure rules and words. The database decides: nearby_vendors() /
// my_favorites() return `delivers_here`, delivery_check() answers for one store, and
// place_order() refuses LOCATION_REQUIRED / OUTSIDE_DELIVERY_AREA. These helpers only
// label what the database said, so every screen says the same thing.

import type { LocationSource } from "./location-store.ts";

export const MIN_DELIVERY_KM = 1;
export const MAX_DELIVERY_KM = 10;
export const DEFAULT_DELIVERY_KM = 3;
export const DELIVERY_KM_CHOICES = Array.from(
  { length: MAX_DELIVERY_KM - MIN_DELIVERY_KM + 1 },
  (_, i) => MIN_DELIVERY_KM + i,
);

// Delivery needs a real spot: the customer's GPS or a pin on the map, never the app's
// default location (same rule as place_order()).
export function isDeliverySpot(source: LocationSource | string | null | undefined): boolean {
  return source === "gps" || source === "pin";
}

// The radius a vendor typed or picked: a whole number of km from 1 to 10, or null.
export function parseDeliveryKm(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(n) || n < MIN_DELIVERY_KM || n > MAX_DELIVERY_KM) return null;
  return n;
}

// For a store and the customer's location:
// "delivers" - it delivers here; "pickup_only" - it delivers, but not to this spot, and it
// has pickup; "no_delivery_here" - it only delivers and not to this spot (it can't serve
// you); null - it doesn't deliver at all, or we don't know yet (delivers_here missing).
export type DeliveryHere = "delivers" | "pickup_only" | "no_delivery_here" | null;

export function deliveryHere(v: {
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivers_here?: boolean | null;
}): DeliveryHere {
  if (!v.offers_delivery || v.delivers_here == null) return null;
  if (v.delivers_here) return "delivers";
  return v.offers_pickup ? "pickup_only" : "no_delivery_here";
}

export const PICKUP_ONLY_TEXT = "Pickup only for your location";
export const NO_DELIVERY_HERE_TEXT = "Doesn't deliver to your location";

// "Delivers within 3 km"
export function deliveryAreaText(km: number): string {
  return `Delivers within ${km} km`;
}

// "I deliver within 3 km" (vendor setup and Store tab)
export function vendorAreaLabel(km: number): string {
  return `I deliver within ${km} km`;
}

// Vendor's order page: "2.4 km from your store" (distance rounded to 100 m by the database).
export function spotDistanceText(distanceM: number | null | undefined): string | null {
  if (distanceM == null || !Number.isFinite(distanceM)) return null;
  if (distanceM < 1000) return `${Math.max(100, Math.round(distanceM / 100) * 100)} m from your store`;
  return `${(Math.round(distanceM / 100) / 10).toFixed(1)} km from your store`;
}

// A link to the delivery spot on OpenStreetMap (opens the browser or a map app).
export function spotMapLink(lat: number, lng: number): string {
  const la = lat.toFixed(5);
  const ln = lng.toFixed(5);
  return `https://www.openstreetmap.org/?mlat=${la}&mlon=${ln}#map=17/${la}/${ln}`;
}
