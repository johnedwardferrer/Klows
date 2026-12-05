// Push notification rules (Step 15b). Pure: no browser or server APIs here, so the browser
// (PushCard), the server (/api/push via push-server.ts) and scripts/test-push.ts share them.
// The database decides what may be saved (save_push_subscription()) and when to send (the
// push_notification triggers); these are the same rules for the screens and the sender.

import { safeLink, type Notification } from "./notifications.ts";

// The browsers' push services. Same list as the CHECK on push_subscriptions.endpoint, so our
// server never posts anywhere else.
export const PUSH_HOSTS = [
  "googleapis.com", // Chrome, Android, Samsung Internet (fcm.googleapis.com)
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari, iPhone (web.push.apple.com)
  "notify.windows.com", // Edge on Windows
] as const;

export function isPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  // The same shape the database checks: "https://<host>/..." with nothing in between.
  if (!/^https:\/\/[a-z0-9.-]+\//.test(endpoint)) return false;
  const host = u.hostname;
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

const P256DH = /^[A-Za-z0-9_+/-]{80,100}={0,2}$/;
const AUTH = /^[A-Za-z0-9_+/-]{16,32}={0,2}$/;

export type SubscriptionKeys = { endpoint: string; p256dh: string; auth: string };

// What we save from PushSubscription.toJSON(); null when it isn't a usable subscription.
export function subscriptionKeys(json: unknown): SubscriptionKeys | null {
  if (!json || typeof json !== "object") return null;
  const j = json as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } | null };
  const p256dh = j.keys?.p256dh;
  const auth = j.keys?.auth;
  if (!isPushEndpoint(j.endpoint)) return null;
  if (typeof p256dh !== "string" || !P256DH.test(p256dh)) return null;
  if (typeof auth !== "string" || !AUTH.test(auth)) return null;
  return { endpoint: j.endpoint as string, p256dh, auth };
}

// The VAPID public key (base64url) as the bytes pushManager.subscribe() wants.
export function vapidKeyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------------------
// What this phone can do (the "Phone notifications" card)
// ---------------------------------------------------------------------------

export type PushEnv = {
  // "serviceWorker" in navigator, "PushManager" in window, "Notification" in window
  hasServiceWorker: boolean;
  hasPush: boolean;
  hasNotification: boolean;
  // Notification.permission
  permission: "default" | "granted" | "denied";
  // iPhone or iPad (iPadOS says "Macintosh" but has a touch screen)
  ios: boolean;
  // Opened from the Home Screen (display-mode: standalone, or navigator.standalone)
  standalone: boolean;
};

export type PushState =
  | "unsupported" // this browser can't do push
  | "ios_home_screen" // iPhone: only after Add to Home Screen, opened from there
  | "blocked" // the user said no (only the browser's settings can change it)
  | "available"; // the button can ask

export function pushState(env: PushEnv): PushState {
  // iPhone Safari outside the Home Screen app has no PushManager at all: explain, don't say "unsupported".
  if (env.ios && !env.standalone) return "ios_home_screen";
  if (!env.hasServiceWorker || !env.hasPush || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "blocked";
  return "available";
}

export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS 13+ asks for the desktop site: "Macintosh" with a touch screen.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export const PUSH_TEXT = {
  title: "Phone notifications",
  off: "Get alerts on this phone even when Klows is closed.",
  on: "On for this phone. Alerts arrive even when Klows is closed.",
  ios: "On iPhone: tap Share, then Add to Home Screen, and open Klows from there. Then turn notifications on.",
  unsupported: "This browser can't show alerts when Klows is closed. Try Chrome on Android.",
  blocked: "Notifications are blocked for Klows. Allow them in your browser's site settings, then try again.",
  notAllowed: "Notifications weren't allowed. Tap the button again and choose Allow.",
  failed: "Couldn't turn on notifications. Check your connection and try again.",
  offFailed: "Couldn't turn off notifications. Check your connection and try again.",
} as const;

// Error codes from save_push_subscription().
export function pushSaveMessage(error: { message?: string } | null | undefined): string {
  const code = error?.message ?? "";
  if (code.includes("NOT_ALLOWED")) return "Your account can't turn on notifications right now.";
  if (code.includes("INVALID_SUBSCRIPTION")) return PUSH_TEXT.unsupported;
  return PUSH_TEXT.failed;
}

// ---------------------------------------------------------------------------
// What we send
// ---------------------------------------------------------------------------

export type PushPayload = {
  title: string;
  body: string;
  // A path inside Klows; the service worker opens it on a tap.
  link: string;
  // Same tag = the new alert replaces the old one on the phone (one per order, one per chat).
  tag: string;
};

export type PushNotification = Pick<Notification, "id" | "kind" | "title" | "body" | "link" | "order_id">;

export function pushTag(n: Pick<Notification, "id" | "kind" | "order_id">): string {
  if (n.order_id != null && n.kind === "message") return `klows-chat-${n.order_id}`;
  if (n.order_id != null && (n.kind === "new_order" || n.kind === "order_status")) return `klows-order-${n.order_id}`;
  return `klows-n-${n.id}`;
}

export function pushPayload(n: PushNotification): PushPayload {
  return {
    title: n.title,
    body: n.body,
    link: safeLink(n.link) ?? "/",
    tag: pushTag(n),
  };
}

// How long the push service keeps trying a phone that is off (seconds), and how urgently.
// Reviews can wait; orders and chat are about now.
export function pushOptions(kind: Notification["kind"]): { TTL: number; urgency: "high" | "normal" } {
  if (kind === "review" || kind === "review_reply") return { TTL: 24 * 3600, urgency: "normal" };
  return { TTL: 6 * 3600, urgency: "high" };
}

// Push services say a subscription is gone with 404 or 410: delete it.
export function subscriptionGone(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
