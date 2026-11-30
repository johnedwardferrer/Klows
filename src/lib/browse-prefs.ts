// The customer's last Browse radius and budget, saved in this browser (localStorage). A
// per-device convenience: if storage is blocked or empty, the defaults are used. The
// storefront and the cart read the budget from here ("Over budget" tag, budget note).
// Read it with useSyncExternalStore(subscribe, getBrowsePrefs, getServerBrowsePrefs).

import { parseBudget, parseKm } from "./browse-filters.ts";

export type BrowsePrefs = { km: number | null; max: number | null };

const KEY = "klows.browse.v1";
const EMPTY: BrowsePrefs = { km: null, max: null };

let saved: BrowsePrefs | undefined;
const listeners = new Set<() => void>();

function read(): BrowsePrefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const o = JSON.parse(raw) as Record<string, unknown>;
    return {
      km: parseKm(o?.km == null ? null : String(o.km)),
      max: parseBudget(o?.max == null ? null : String(o.max)),
    };
  } catch {
    return EMPTY;
  }
}

export function getBrowsePrefs(): BrowsePrefs {
  if (saved === undefined) saved = read();
  return saved;
}

// On the server (and during hydration) nothing is known yet.
export function getServerBrowsePrefs(): BrowsePrefs | undefined {
  return undefined;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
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

export function saveBrowsePrefs(next: BrowsePrefs) {
  const current = getBrowsePrefs();
  if (current.km === next.km && current.max === next.max) return;
  saved = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage blocked (private mode etc.): keep it for this page visit only.
  }
  listeners.forEach((l) => l());
}
