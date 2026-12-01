"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Backup refresh while the page is open (phones sleep and sockets drop).
const POLL_MS = 10_000;

// A table to listen to, optionally filtered ("id=eq.1001", "order_id=eq.1001").
export type LiveSource = { table: "orders" | "messages" | "notifications"; filter?: string };

// pollHidden: also refresh every 10 seconds while the tab is in the background (browsers
// slow this to about once a minute), so a vendor's phone still beeps if Realtime drops.
export type LiveOptions = { pollHidden?: boolean };

// Live updates (CLAUDE.md "Live updates"): Supabase Realtime on the given tables (RLS sends
// only rows you may read; hidden columns are not sent), PLUS a refresh every 10 seconds and
// when the page becomes visible again. Every event just means "refetch".
// Returns true once Realtime has confirmed the subscription (the channel's `system`
// message with extension postgres_changes and status ok).
export function useLive(refetch: () => unknown, sources: LiveSource[], options: LiveOptions = {}): boolean {
  const pollHidden = options.pollHidden === true;
  const latest = useRef(refetch);
  useEffect(() => {
    latest.current = refetch;
  });
  const [live, setLive] = useState(false);
  // A stable key, so a new array with the same sources doesn't rejoin.
  const key = sources.map((s) => `${s.table}:${s.filter ?? ""}`).join("|");

  useEffect(() => {
    const list: LiveSource[] = key.split("|").map((part) => {
      const [table, ...rest] = part.split(":");
      const filter = rest.join(":");
      return { table: table as LiveSource["table"], ...(filter ? { filter } : {}) };
    });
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
        let ch = supabase.channel(`live:${key}:${Math.random().toString(36).slice(2)}`);
        for (const s of list) {
          ch = ch.on(
            "postgres_changes",
            { event: "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) },
            run,
          );
        }
        channel = ch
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
      if (pollHidden || document.visibilityState === "visible") run();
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
  }, [key, pollHidden]);

  return live;
}

// Orders only: all of yours, or one order. Used by the customer and vendor order screens.
export function useLiveOrders(refetch: () => unknown, orderId?: number): boolean {
  return useLive(refetch, [{ table: "orders", ...(orderId ? { filter: `id=eq.${orderId}` } : {}) }]);
}
