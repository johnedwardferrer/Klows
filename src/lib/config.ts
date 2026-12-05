// App configuration read from environment variables. The NEXT_PUBLIC_DEFAULT_* variables
// are read ONLY here (CLAUDE.md "Environment variables"). They must be written out in full
// (process.env.NEXT_PUBLIC_...) so Next.js can inline them into the browser bundle.

// Demo location (the CvSU Imus campus, Palico IV, Imus), used when the variables are empty
// or invalid.
const DEMO_LOCATION = {
  lat: 14.4286,
  lng: 120.9472,
  label: "CvSU Imus",
};

function parseCoord(value: string | undefined, max: number): number | null {
  if (!value || !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

const envLat = parseCoord(process.env.NEXT_PUBLIC_DEFAULT_LAT, 90);
const envLng = parseCoord(process.env.NEXT_PUBLIC_DEFAULT_LNG, 180);
const envLabel = process.env.NEXT_PUBLIC_DEFAULT_LOCATION_LABEL?.trim();
const useEnv = envLat !== null && envLng !== null;

// The customer's location when they have not shared GPS or picked a spot on the map.
export const DEFAULT_LOCATION: { lat: number; lng: number; label: string } = useEnv
  ? { lat: envLat, lng: envLng, label: envLabel || "Default location" }
  : DEMO_LOCATION;

// "Nearby" radius for nearby_vendors(). Home, Browse and the map all use this.
export const NEARBY_RADIUS_M = 10_000;

// Step 20: the Cloudflare Turnstile site key (public). Empty = no CAPTCHA widget; then
// Supabase Auth's CAPTCHA protection must be off too, or nobody can log in.
export const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
