"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { useLive } from "@/components/use-live-orders";
import { loadUnread, type UnreadMap } from "@/lib/chat";
import { createClient } from "@/lib/supabase/client";

type UnreadContext = {
  // Unread messages from the other person, per order id.
  unread: UnreadMap;
  refresh: () => Promise<void>;
};

const Ctx = createContext<UnreadContext | null>(null);

const EMPTY: UnreadMap = new Map();

// Unread chat messages for the badges (Step 14): order cards, the Orders tab and the order
// page's Chat button. Used by both the customer and vendor layouts. Kept up to date with
// Realtime on messages (RLS sends only your own orders' messages), the 10-second refresh
// and a refresh when the page is visible again.
// initial = [order id, unread] pairs loaded by the layout on the server.
export function ChatUnreadProvider({ initial, children }: { initial: [number, number][]; children: React.ReactNode }) {
  const [unread, setUnread] = useState<UnreadMap>(() => new Map(initial));
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const fresh = await loadUnread(createClient());
      if (mine !== seq.current) return;
      setUnread((old) => (sameMap(old, fresh) ? old : fresh));
    } catch (err) {
      // Badges only: keep the last counts and try again on the next refresh.
      console.warn("Loading unread messages failed:", err);
    }
  }, []);

  useLive(refresh, [{ table: "messages" }]);

  return <Ctx.Provider value={{ unread, refresh }}>{children}</Ctx.Provider>;
}

export function useChatUnread(): UnreadContext {
  return useContext(Ctx) ?? { unread: EMPTY, refresh: async () => {} };
}

function sameMap(a: UnreadMap, b: UnreadMap): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}
