"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Backup refresh while the page is open (phones sleep and sockets drop).
const POLL_MS = 10_000;

// Live updates for order screens (CLAUDE.md "Live updates"): Supabase Realtime on `orders`
// (RLS sends only your own orders; hidden columns are not sent), PLUS a refresh every
// 10 seconds and when the page becomes visible again. Every event just means "refetch".
// Returns true once Realtime has confirmed the subscription (the channel's `system`
// message with extension postgres_changes and status ok).
// Pass orderId to listen to one order only. Used by customer and vendor screens.
export function useLiveOrders(refetch: () => unknown, orderId?: number): boolean {
  const latest = useRef(refetch);
  useEffect(() => {
    latest.current = refetch;
  });
  const [live, setLive] = useState(false);

  useEffect(() => {
    const run = () => {
      latest.current();
    };
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let stopped = false;

    // Give Realtime the logged-in user's token BEFORE joining. On a fresh page load the
    // session is still loading, and a channel that joins without it joins as logged out:
    // Realtime then refuses a filtered subscription ("invalid column for filter id") and
    // the page would only update every 10 seconds. setAuth() with no token asks the client
    // for the current session (and keeps refreshing it).
    supabase.realtime
      .setAuth()
      .catch((err) => console.warn("Realtime auth failed; using the 10-second refresh.", err))
      .then(() => {
        if (stopped) return;
        channel = supabase
          .channel(`orders:${orderId ?? "mine"}:${Math.random().toString(36).slice(2)}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "orders", ...(orderId ? { filter: `id=eq.${orderId}` } : {}) },
            run,
          )
          .on("system", {}, (payload: { extension?: string; status?: string }) => {
            if (payload?.extension !== "postgres_changes") return;
            if (payload?.status === "ok") {
              setLive(true);
              // Catch anything that changed while we were connecting.
              run();
            } else {
              setLive(false);
            }
          })
          .subscribe((status) => {
            if (status !== "SUBSCRIBED") setLive(false);
          });
      });

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", run);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", run);
      if (channel) supabase.removeChannel(channel);
    };
  }, [orderId]);

  return live;
}
