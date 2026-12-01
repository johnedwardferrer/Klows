import type { SupabaseClient } from "@supabase/supabase-js";

// In-app notifications (Step 15). Database triggers create every row (new order, status
// changes, chat messages, reviews, replies) and RLS shows each user only their own; this file
// works out what to show: the list, the unread count, which rows get a toast, the tab title
// and which rows count as seen because you are on their page. Pure apart from the loader,
// so scripts/test-notifications.ts can import it with Node.

export type NotificationKind = "new_order" | "order_status" | "message" | "review" | "review_reply";

export type Notification = {
  id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  order_id: number | null;
  message_count: number;
  created_at: string;
  read_at: string | null;
};

export const NOTIFICATION_COLUMNS = "id, kind, title, body, link, order_id, message_count, created_at, read_at";

// How many of the newest notifications the bell's screen shows.
export const NOTIFICATION_PAGE = 50;

export type NotificationData = { list: Notification[]; unread: number };

export async function loadNotifications(supabase: SupabaseClient): Promise<NotificationData> {
  const [list, count] = await Promise.all([
    supabase
      .from("notifications")
      .select(NOTIFICATION_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(NOTIFICATION_PAGE),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error) throw new Error(list.error.message);
  if (count.error) throw new Error(count.error.message);
  return {
    list: ((list.data ?? []) as Notification[]).map((n) => ({
      ...n,
      id: Number(n.id),
      order_id: n.order_id == null ? null : Number(n.order_id),
      message_count: Number(n.message_count ?? 1),
    })),
    unread: count.count ?? 0,
  };
}

// Marks notifications read: ids = these, null = all of yours. NotificationProvider calls it
// with the user's own browser client, NOT through a Server Action: Next runs a page's Server
// Actions one at a time, so an automatic "read" that is slow would hold up the vendor's
// Accept button. Safe because the database decides: RLS (own rows only), the column grant
// (read_at only) and the trigger (set once, to now).
export async function markNotificationsReadWith(
  supabase: SupabaseClient,
  ids: number[] | null,
): Promise<{ ok: boolean }> {
  let list: number[] | null = null;
  if (ids !== null) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) return { ok: false };
    if (!ids.every((id) => Number.isSafeInteger(id) && id > 0)) return { ok: false };
    list = [...new Set(ids)];
  }
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: list });
  if (error) {
    console.warn("Marking notifications read failed:", error.message);
    return { ok: false };
  }
  return { ok: true };
}

// A grouped chat notification changes (new text, new time) with each message, so a toast is
// due whenever this key is new, not only when the id is.
export function toastKey(n: Pick<Notification, "id" | "created_at">): string {
  return `${n.id}@${n.created_at}`;
}

// Only paths inside the app are opened (the database already refuses anything else).
export function safeLink(link: string): string | null {
  const l = String(link ?? "");
  if (!l.startsWith("/") || l.startsWith("//") || l.includes("\\")) return null;
  return l;
}

// The page part of a link ("/orders/1001#rate" -> "/orders/1001").
export function linkPath(link: string): string {
  const safe = safeLink(link);
  if (!safe) return "";
  const cut = safe.search(/[?#]/);
  const path = cut === -1 ? safe : safe.slice(0, cut);
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function onPage(n: Pick<Notification, "link">, pathname: string): boolean {
  const p = linkPath(n.link);
  return p !== "" && p === linkPath(pathname);
}

// Which notifications get a toast after a refresh: unread ones we haven't toasted yet
// (a new row, or a chat row that got a new message), oldest first, except a chat
// notification while you are in that chat (you're reading it already).
export function toastsToShow(list: Notification[], seen: Set<string>, pathname: string): Notification[] {
  return list
    .filter((n) => !n.read_at && !seen.has(toastKey(n)))
    .filter((n) => !(n.kind === "message" && onPage(n, pathname)))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
}

// Unread notifications whose page you are on: you are looking at it, so it counts as read.
export function seenOnPage(list: Notification[], pathname: string): number[] {
  return list.filter((n) => !n.read_at && onPage(n, pathname)).map((n) => n.id);
}

// "(3) Orders · Klows": the unread count in front of the page's own title.
const PREFIX = /^\(\d+\+?\)\s/;

export function titleWithCount(title: string, unread: number): string {
  const base = String(title ?? "").replace(PREFIX, "");
  return unread > 0 ? `(${badgeText(unread)}) ${base}` : base;
}

export function badgeText(n: number): string {
  return n > 99 ? "99+" : String(n);
}

// The list with some rows marked read right away (until the next refresh confirms it).
export function markedRead(data: NotificationData, ids: number[] | null, now: string): NotificationData {
  let marked = 0;
  const list = data.list.map((n) => {
    if (n.read_at || (ids && !ids.includes(n.id))) return n;
    marked++;
    return { ...n, read_at: now };
  });
  return { list, unread: ids ? Math.max(0, data.unread - marked) : 0 };
}

// A new order makes the vendor's phone beep.
export function wantsSound(n: Pick<Notification, "kind">): boolean {
  return n.kind === "new_order";
}

// "Just now", "5 min ago", "3 h ago", then the date ("Nov 29"). The phone's own clock and
// zone: it says how long ago, not a store time.
export function timeAgo(iso: string, now: Date = new Date(), timeZone?: string): string {
  const then = new Date(iso);
  const mins = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (!Number.isFinite(mins)) return "";
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", ...(timeZone ? { timeZone } : {}) }).format(then);
}
