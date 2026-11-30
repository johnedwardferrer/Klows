"use client";

import { useSyncExternalStore } from "react";
import { getBrowsePrefs, getServerBrowsePrefs, subscribe } from "@/lib/browse-prefs";

// The saved Browse radius and budget (undefined until read in the browser).
export function useBrowsePrefs() {
  return useSyncExternalStore(subscribe, getBrowsePrefs, getServerBrowsePrefs);
}

// The customer's "spend up to" budget in pesos, or null when none is set.
export function useBudget(): number | null {
  return useBrowsePrefs()?.max ?? null;
}
