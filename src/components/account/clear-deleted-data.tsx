"use client";

import { useEffect } from "react";
import { DELETING_KEY, klowsStorageKeys } from "@/lib/privacy";
import { dropDeletedPush } from "@/lib/push-client";

// Step 18: after "Delete my account", removes that account's Klows data from this phone
// (its cart, sound setting and push alerts, and the phone-wide location, chosen time and Browse filters).
// Used on the pages the delete action sends the phone to ("/?deleted=1", "/login?deleted=retry").
export function ClearDeletedData() {
  useEffect(() => {
    try {
      const userId = window.sessionStorage.getItem(DELETING_KEY);
      if (!userId) return;
      // Step 15b: its push subscription on this phone (the database already removed the rows).
      void dropDeletedPush(userId);
      klowsStorageKeys(Object.keys(window.localStorage), userId).forEach((k) => window.localStorage.removeItem(k));
      window.sessionStorage.removeItem(DELETING_KEY);
    } catch {
      // Storage blocked: nothing was saved.
    }
  }, []);
  return null;
}
