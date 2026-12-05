// Push notifications in the browser (Step 15b): the service worker, the browser's push
// subscription, and saving it (save_push_subscription(), or a delete of your own row; RLS
// decides). Browser only: call these from effects and event handlers.
//
// A phone can be shared: "klows.push.v1.<user id>" marks that THIS account turned
// notifications on in this browser. Another account's subscription is never saved for you,
// and logging out removes this browser's subscription, so nobody gets someone else's alerts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isIos, pushSaveMessage, pushState, PUSH_TEXT, subscriptionKeys, vapidKeyBytes, type PushEnv, type PushState } from "./push.ts";

export const SW_PATH = "/sw.js";
const OWNER_PREFIX = "klows.push.v1.";

function ownerKey(userId: string): string {
  return `${OWNER_PREFIX}${userId}`;
}

function readOwner(userId: string): boolean {
  try {
    return window.localStorage.getItem(ownerKey(userId)) === "1";
  } catch {
    return false;
  }
}

function writeOwner(userId: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(ownerKey(userId), "1");
    else window.localStorage.removeItem(ownerKey(userId));
  } catch {
    // Storage blocked: the subscription still works; it just isn't re-synced later.
  }
}

export function pushEnv(): PushEnv {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return {
    hasServiceWorker: "serviceWorker" in nav,
    hasPush: "PushManager" in window,
    hasNotification: "Notification" in window,
    permission: "Notification" in window ? Notification.permission : "default",
    ios: isIos(nav.userAgent, nav.maxTouchPoints ?? 0),
    standalone: window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true,
  };
}

export function currentPushState(): PushState {
  return pushState(pushEnv());
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration("/")) ?? null;
}

async function browserSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Is push on for this account in this browser?
export async function pushIsOn(userId: string): Promise<boolean> {
  if (currentPushState() !== "available" || Notification.permission !== "granted") return false;
  if (!readOwner(userId)) return false;
  return (await browserSubscription()) !== null;
}

async function save(supabase: SupabaseClient, sub: PushSubscription): Promise<string | null> {
  const keys = subscriptionKeys(sub.toJSON());
  if (!keys) return PUSH_TEXT.unsupported;
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: keys.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  return error ? pushSaveMessage(error) : null;
}

// The "Turn on notifications" button: asks the browser (only ever from this tap), subscribes
// and saves. Returns null when it worked, else the message to show.
export async function turnOnPush(supabase: SupabaseClient, userId: string): Promise<string | null> {
  const state = currentPushState();
  if (state === "ios_home_screen") return PUSH_TEXT.ios;
  if (state === "unsupported") return PUSH_TEXT.unsupported;
  if (state === "blocked") return PUSH_TEXT.blocked;
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) return PUSH_TEXT.unsupported;

  const permission = await Notification.requestPermission();
  if (permission === "denied") return PUSH_TEXT.blocked;
  if (permission !== "granted") return PUSH_TEXT.notAllowed;

  try {
    await navigator.serviceWorker.register(SW_PATH, { scope: "/" });
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // A subscription made by another account here: start a fresh one for this account.
    if (sub && !readOwner(userId)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(vapid) });
    const failed = await save(supabase, sub);
    if (failed) return failed;
    writeOwner(userId, true);
    return null;
  } catch {
    return PUSH_TEXT.failed;
  }
}

// "Turn off": removes this browser's row and its subscription. Returns null when it worked.
export async function turnOffPush(supabase: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const sub = await browserSubscription();
    if (sub) {
      const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      if (error) return PUSH_TEXT.offFailed;
      await sub.unsubscribe();
    }
    writeOwner(userId, false);
    return null;
  } catch {
    return PUSH_TEXT.offFailed;
  }
}

// Logging out on this phone: no more alerts here until this account logs in again (its
// "klows.push.v1.<id>" mark stays, so syncPush() turns them back on after the next login;
// another account never gets them). Best effort and quick, so a bad connection never blocks
// logging out: a row left behind is removed when the push service says it's gone (the
// browser's subscription is dropped here), or moves to the next account that turns
// notifications on in this browser.
export async function forgetPushHere(supabase: SupabaseClient): Promise<void> {
  const work = (async () => {
    const sub = await browserSubscription();
    if (!sub) return;
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  })().catch(() => undefined);
  await Promise.race([work, new Promise((r) => setTimeout(r, 3000))]);
}

// After deleting an account (ClearDeletedData): the database already removed its rows;
// this drops the browser's subscription if it was that account's.
export async function dropDeletedPush(userId: string): Promise<void> {
  try {
    if (!readOwner(userId)) return;
    writeOwner(userId, false);
    const sub = await browserSubscription();
    await sub?.unsubscribe();
  } catch {
    // Nothing to do: the push service drops it, and no row points to it.
  }
}

// Every page load in the customer/vendor layouts (never asks for permission):
// - this account turned push on here: re-save the browser's subscription (a browser may
//   replace it), or make a new one if it disappeared;
// - the browser holds another account's subscription: drop it, so that account's alerts
//   don't show on this phone while you use it.
export async function syncPush(supabase: SupabaseClient, userId: string): Promise<void> {
  try {
    if (currentPushState() !== "available") return;
    const reg = await registration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!readOwner(userId)) {
      if (sub) await sub.unsubscribe();
      return;
    }
    if (Notification.permission !== "granted") {
      writeOwner(userId, false);
      return;
    }
    const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapid) return;
    const r = reg ?? (await navigator.serviceWorker.register(SW_PATH, { scope: "/" }));
    const ready = reg ? r : await navigator.serviceWorker.ready;
    const now = sub ?? (await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(vapid) }));
    await save(supabase, now);
  } catch {
    // Quiet: the card on Account / the Store tab shows the real state.
  }
}
