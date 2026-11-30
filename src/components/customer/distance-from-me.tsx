"use client";

import { formatDistance } from "@/lib/format";
import { distanceMeters } from "@/lib/geo";
import { useCustomerLocation } from "./location-provider";

// "about 1.2 km away", from the customer's location to a vendor's approximate spot.
export function DistanceFromMe({ lat, lng }: { lat: number; lng: number }) {
  const { location, ready } = useCustomerLocation();
  if (!ready) return null;
  const m = distanceMeters(location, { lat, lng });
  return <>about {formatDistance(m)} away</>;
}
