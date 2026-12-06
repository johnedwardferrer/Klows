"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { useLive } from "@/components/use-live-orders";
import type { Role } from "@/lib/auth/roles";
import {
  loadNotifications,
  markNotificationsReadWith,
  markedRead,
  safeLink,
  seenOnPage,
  titleWithCount,
  toastKey,
  toastsToShow,
  wantsSound,
  type Notification,
  type NotificationData,
} from "@/lib/notifications";
import { syncPush } from "@/lib/push-client";
import { loadSoundOn, playNewOrderSound, saveSoundOn, soundReady, subscribeSound, unlockSound } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";

type NotificationContext = {
  role: Role;
  userId: string;
  // null until the first load worked.
  data: NotificationData | null;
  failed: boolean;
  refresh: () => Promise<void>;
  // ids = these; null = all.
  markRead: (ids: number[] | null) => Promise<void>;
  // The notifications screen for this role.
  href: string;
  // Vendors only: the "New order sound" switch (saved on this phone).
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
};

const Ctx = createContext<NotificationContext | null>(null);

export function useNotifications(): NotificationContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationProvider");
  return ctx;
}

const TOAST_MS = 6000;
const MAX_TOASTS = 3;

// In-app notifications for both roles (Step 15), in both layouts. Rows come from database
// triggers only. Kept up to date with Realtime on notifications (RLS sends only your own),
// the 10-second refresh (also in a background tab) and a refresh when the page is visible.
// Shows a toast for each new notification (and each new chat message in a grouped one),
// puts "(N)" in the tab title, marks a notification read when you are on its page, and
// for vendors beeps on a new order.
// initial = what the layout loaded on the server (null if that failed).
export function NotificationProvider({
  role,
  userId,
  initial,
  children,
}: {
  role: Role;
  userId: string;
  initial: NotificationData | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [loaded, setData] = useState<NotificationData | null>(initial);
  const [failed, setFailed] = useState(false);
  const [toasts, setToasts] = useState<{ n: Notification; until: number }[]>([]);
  const seen = useRef<Set<string> | null>(initial ? new Set(initial.list.map(toastKey)) : null);
  const seq = useRef(0);
  const pathRef = useRef(pathname);
  const vendor = role === "vendor";
  // Vendors: the "New order sound" switch (this phone) and whether the browser allows sound.
  const soundOn = useSyncExternalStore(subscribeSound, () => vendor && loadSoundOn(userId), () => vendor);
  const soundOk = useSyncExternalStore(subscribeSound, () => !vendor || soundReady(), () => true);
  const soundRef = useRef(soundOn);
  // Marking read goes straight to the database with the user's own browser session (RLS:
  // own rows, read_at only, set once), not through a Server Action: Next runs a page's
  // Server Actions one at a time, so a slow automatic "read" would hold up the vendor's
  // Accept button behind it.
  const markAction = useCallback((ids: number[] | null) => markNotificationsReadWith(createClient(), ids), []);
  const asked = useRef(new Set<number>());

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  // On a notification's page right now (the order, its chat, Reviews): you're looking at it,
  // so it shows as read at once; the effect below tells the database.
  const onPageIds = useMemo(() => (loaded ? seenOnPage(loaded.list, pathname) : []), [loaded, pathname]);
  const data = useMemo(
    () => (loaded && onPageIds.length ? markedRead(loaded, onPageIds, loaded.list[0]?.created_at ?? "") : loaded),
    [loaded, onPageIds],
  );

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const markRead = useCallback(
    async (ids: number[] | null) => {
      if (ids && ids.length === 0) return;
      setData((d) => (d ? markedRead(d, ids, new Date().toISOString()) : d));
      try {
        await markAction(ids);
      } catch (err) {
        console.warn("Marking notifications read failed:", err);
      }
    },
    [markAction],
  );

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const fresh = await loadNotifications(createClient());
      if (mine !== seq.current) return;
      const path = pathRef.current;
      if (seen.current) {
        const due = toastsToShow(fresh.list, seen.current, path);
        if (due.length) {
          const until = Date.now() + TOAST_MS;
          setToasts((t) => [...t, ...due.map((n) => ({ n, until }))].slice(-MAX_TOASTS));
          if (vendor && soundRef.current && due.some(wantsSound)) playNewOrderSound();
        }
      }
      // Everything loaded now has had its chance at a toast.
      seen.current = new Set([...(seen.current ?? []), ...fresh.list.map(toastKey)]);
      setData(fresh);
      setFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.warn("Loading notifications failed:", err);
      setFailed(true);
    }
  }, [vendor]);

  useLive(refresh, [{ table: "notifications" }], { pollHidden: true });

  // Step 15b: keep this phone's push subscription in step with the account (never asks).
  useEffect(() => {
    void syncPush(createClient(), userId);
  }, [userId]);

  // Opening a page, or a notification arriving while you are on its page, marks it read
  // (each id asked for once; a hidden tab waits until it is visible and refreshes).
  useEffect(() => {
    if (document.visibilityState !== "visible") return;
    const ids = onPageIds.filter((id) => !asked.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    markAction(ids).catch((err) => console.warn("Marking notifications read failed:", err));
  }, [onPageIds, markAction]);

  // Each toast disappears a few seconds after it appeared.
  useEffect(() => {
    if (!toasts.length) return;
    const next = Math.min(...toasts.map((t) => t.until));
    const t = setTimeout(() => setToasts((list) => list.filter((x) => x.until > Date.now())), Math.max(0, next - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [toasts]);

  // "(3) Orders · Klows": kept in front of whatever title the page sets.
  const unread = data?.unread ?? 0;
  useEffect(() => {
    const apply = () => {
      const want = titleWithCount(document.title, unread);
      if (document.title !== want) document.title = want;
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      obs.disconnect();
      document.title = titleWithCount(document.title, 0);
    };
  }, [unread, pathname]);

  // Vendors: any tap on the page lets the browser play sound from then on.
  useEffect(() => {
    if (!vendor) return;
    const unlock = (e: Event) => {
      // The bar's own tap turns sound on AND plays it; leave that one to the bar.
      if (e.target instanceof Element && e.target.closest("[data-sound-bar]")) return;
      if (!soundReady()) void unlockSound();
    };
    const events = ["pointerdown", "touchend", "keydown", "click"] as const;
    events.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, unlock, { capture: true }));
  }, [vendor]);

  const setSoundOn = useCallback(
    (on: boolean) => {
      soundRef.current = on;
      saveSoundOn(userId, on);
      // Turning it on is a tap, so the browser allows sound: play it once to show it works.
      if (on) void unlockSound().then(() => playNewOrderSound());
    },
    [userId],
  );

  // The bar's tap: turn sound on and play it once, so the vendor hears that it works.
  const confirmSound = useCallback(() => {
    void unlockSound().then((ok) => {
      if (ok) playNewOrderSound();
    });
  }, []);

  const href = vendor ? "/vendor/notifications" : "/notifications";
  const inChat = pathname.endsWith("/chat");
  const showSoundBar = vendor && soundOn && !soundOk && !inChat;

  return (
    <Ctx.Provider value={{ role, userId, data, failed, refresh, markRead, href, soundOn, setSoundOn }}>
      {children}
      {/* Room for the sound bar (below), so it never covers the end of the page. */}
      {showSoundBar && <div aria-hidden="true" className="h-16" />}

      <div
        aria-live="assertive"
        className="pointer-events-none fixed inset-x-0 top-3 z-[1500] mx-auto grid max-w-sm grid-cols-1 gap-2 px-4"
      >
        {toasts.map(({ n }) => (
          <Toast key={toastKey(n)} n={n} onClose={() => setToasts((list) => list.filter((x) => x.n !== n))} />
        ))}
      </div>

      {showSoundBar && (
        <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[1000] mx-auto max-w-(--app-w) px-3 pb-2">
          <button
            type="button"
            data-testid="sound-bar"
            data-sound-bar
            // pointerdown, not click: the page-wide unlock above already turns sound on at
            // pointerdown, the bar then disappears, and the click would land on whatever is
            // under it. A keyboard "click" (detail 0) still works.
            onPointerDown={confirmSound}
            onClick={(e) => {
              if (e.detail === 0) confirmSound();
            }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-btn bg-primary px-4 text-[15px] font-semibold text-white shadow-raised active:bg-primary-dark"
          >
            <Icon name="bell" className="h-5 w-5" />
            Tap to turn on sound for new orders
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}

// The whole toast opens its page; × closes it (it sits over the header for a few seconds).
function Toast({ n, onClose }: { n: Notification; onClose: () => void }) {
  const link = safeLink(n.link);
  const content = (
    <>
      <Icon name={n.kind === "message" ? "chat" : "bell"} className="h-[18px] w-[18px] flex-none" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold">{n.title}</span>
        {n.body && <span className="block truncate text-[13px] text-white/75">{n.body}</span>}
      </span>
    </>
  );
  const main = "flex min-h-12 min-w-0 flex-1 items-center gap-2.5 py-1.5 pl-3.5";
  return (
    <div
      data-testid="notification-toast"
      data-kind={n.kind}
      className="animate-rise pointer-events-auto flex items-center rounded-card bg-ink text-white shadow-raised"
    >
      {link ? (
        <Link href={link} onClick={onClose} className={main} data-testid="toast-open">
          {content}
        </Link>
      ) : (
        <div className={main}>{content}</div>
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="grid h-11 w-11 flex-none place-items-center rounded-full text-white/75 active:bg-white/15"
      >
        <Icon name="x" className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}
