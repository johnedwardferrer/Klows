"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadFavoriteIds, setFavoriteWith, toggleId } from "@/lib/favorites";
import { createClient } from "@/lib/supabase/client";

type FavoritesValue = {
  // Favorite store ids, newest first.
  ids: string[];
  isFavorite: (vendorId: string) => boolean;
  toggle: (vendorId: string, vendorName: string) => void;
};

const FavoritesContext = createContext<FavoritesValue | null>(null);

export function useFavorites(): FavoritesValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used inside <FavoritesProvider>");
  return ctx;
}

// The customer's favorite stores (Step 16) for every customer screen. The first list comes
// from the layout (null when it failed; loaded again here). A tap changes the heart at once
// and saves straight to the database with the browser client (RLS decides, like marking
// notifications read), so a slow save never holds up a Server Action. On failure the heart
// goes back and a short message says so.
export function FavoritesProvider({
  initial,
  children,
}: {
  initial: string[] | null;
  children: React.ReactNode;
}) {
  const [ids, setIds] = useState<string[]>(initial ?? []);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  // Taps on the same store are saved one after another, newest wins.
  const queue = useRef(new Map<string, Promise<void>>());

  useEffect(() => {
    if (initial !== null) return;
    let stale = false;
    loadFavoriteIds(createClient()).then(
      (loaded) => {
        if (!stale) setIds(loaded);
      },
      (err: Error) => console.error("Loading favorites failed:", err.message),
    );
    return () => {
      stale = true;
    };
  }, [initial]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // The ids as of the last tap (state updates land later), so quick taps toggle correctly.
  const current = useRef(ids);
  useEffect(() => {
    current.current = ids;
  }, [ids]);

  const toggle = useCallback((vendorId: string, vendorName: string) => {
    const on = !current.current.includes(vendorId);
    current.current = toggleId(current.current, vendorId, on);
    setIds(current.current);
    const name = vendorName || "this store";
    const prev = queue.current.get(vendorId) ?? Promise.resolve();
    const next = prev.then(async () => {
      const error = await setFavoriteWith(createClient(), vendorId, on);
      if (error) {
        console.error("Saving favorite failed:", error);
        current.current = toggleId(current.current, vendorId, !on);
        setIds(current.current);
        setToast({ id: Date.now(), text: "Couldn't save. Check your connection and try again." });
      } else {
        setToast({ id: Date.now(), text: on ? `Saved ${name} to your favorites` : `Removed ${name} from your favorites` });
      }
    });
    queue.current.set(vendorId, next);
  }, []);

  const value = useMemo<FavoritesValue>(
    () => ({ ids, isFavorite: (id) => ids.includes(id), toggle }),
    [ids, toggle],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[62px] z-[1500] flex justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            data-testid="favorite-toast"
            className="animate-rise flex max-w-sm items-center gap-2.5 rounded-full bg-ink px-4 py-2.5 text-[14px] font-semibold text-white shadow-raised"
          >
            <span className="min-w-0 truncate">{toast.text}</span>
          </div>
        )}
      </div>
    </FavoritesContext.Provider>
  );
}

// The heart: 44 px, filled ube when saved. Sits on a card, so it stops the card's link.
export function HeartButton({
  vendorId,
  vendorName,
  className = "",
  onImage = false,
}: {
  vendorId: string;
  vendorName: string;
  className?: string;
  // On a banner/photo: a white round background so it shows on any picture.
  onImage?: boolean;
}) {
  const { isFavorite, toggle } = useFavorites();
  const saved = isFavorite(vendorId);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${vendorName} from favorites` : `Save ${vendorName} to favorites`}
      data-testid="heart"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(vendorId, vendorName);
      }}
      className={`flex h-11 w-11 flex-none items-center justify-center rounded-full ${
        onImage ? "bg-surface/95 shadow-card" : ""
      } ${saved ? "text-primary" : "text-muted"} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill={saved ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-[22px] w-[22px]"
      >
        <path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" />
      </svg>
    </button>
  );
}
