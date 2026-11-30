"use client";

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
    const channel = supabase
      .channel(`orders:${orderId ?? "mine"}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", ...(orderId ? { filter: `id=eq.${orderId}` } : {}) },
        run,
      )
      .on("system", {}, (payload: { extension?: string; status?: string }) => {
        if (payload?.extension === "postgres_changes" && payload?.status === "ok") {
          setLive(true);
          // Catch anything that changed while we were connecting.
          run();
        }
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") setLive(false);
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
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", run);
      supabase.removeChannel(channel);
    };
  }, [orderId]);

  return live;
}
