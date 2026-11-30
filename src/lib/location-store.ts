// The customer's chosen location, saved in this browser (localStorage). It is a per-device
// convenience: if storage is blocked or empty, the app uses the default location.
// Read it with useSyncExternalStore(subscribe, getSavedLocation, getServerSavedLocation).

export type LocationSource = "gps" | "pin" | "default";
export type SavedLocation = { lat: number; lng: number; source: LocationSource };

const KEY = "klows.location.v1";

// undefined = not read yet; null = nothing saved.
let saved: SavedLocation | null | undefined;
const listeners = new Set<() => void>();

function isValid(v: unknown): v is SavedLocation {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.lat === "number" &&
    typeof o.lng === "number" &&
    Math.abs(o.lat) <= 90 &&
    Math.abs(o.lng) <= 180 &&
    (o.source === "gps" || o.source === "pin" || o.source === "default")
  );
}

function read(): SavedLocation | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function getSavedLocation(): SavedLocation | null {
  if (saved === undefined) saved = read();
  return saved;
}

// On the server (and during hydration) nothing is known yet.
export function getServerSavedLocation(): SavedLocation | null | undefined {
  return undefined;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed the location.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    saved = read();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveLocation(next: SavedLocation) {
  saved = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage blocked (private mode etc.): keep it for this page visit only.
  }
  listeners.forEach((l) => l());
}
