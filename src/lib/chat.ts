import type { SupabaseClient } from "@supabase/supabase-js";
// ".ts" so scripts/test-chat.ts can import this file directly with Node.
import type { Fulfillment, OrderStatus } from "./orders.ts";

// Order chat (Step 14): text messages inside one order, between its customer and the store.
// The database decides every rule (messages RLS + trigger, send_message()); this file only
// works out what to show: when the chat closes, the text checks, messages for error codes,
// the vendor's quick replies and the unread badges.

export type ChatMessage = {
  id: number;
  order_id: number;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export const MESSAGE_COLUMNS = "id, order_id, sender_id, body, created_at, read_at";

export const MAX_MESSAGE = 1000;
// The counter under the text box shows from here on.
export const COUNTER_FROM = 900;
// Sending closes this long after the order ends (completed, declined or cancelled).
export const CHAT_OPEN_HOURS = 24;
// At most about 1 message per second (the database refuses faster ones with TOO_FAST).
export const SEND_GAP_MS = 1000;
// How many of the newest messages the chat screen loads.
export const CHAT_PAGE = 200;

const ENDED: OrderStatus[] = ["completed", "declined", "cancelled"];

type ChatOrder = { status: OrderStatus; ended_at: string | null };

// When sending closes: null while the order is active (no end yet). An ended order with no
// ended_at counts as closed (the same rule as public.chat_open()).
export function chatClosesAt(order: ChatOrder): Date | null {
  if (!ENDED.includes(order.status)) return null;
  if (!order.ended_at) return new Date(0);
  return new Date(new Date(order.ended_at).getTime() + CHAT_OPEN_HOURS * 3600_000);
}

export function isChatOpen(order: ChatOrder, now: Date = new Date()): boolean {
  const closes = chatClosesAt(order);
  return closes === null || closes.getTime() > now.getTime();
}

// The Chat button shows while sending is open, or when there is something to read.
export function showChatButton(order: ChatOrder, hasMessages: boolean, now: Date = new Date()): boolean {
  return hasMessages || isChatOpen(order, now);
}

// Spaces and new lines at the ends don't count (the database trims them too).
export function cleanMessage(text: string): string {
  return String(text ?? "").replace(/^\s+|\s+$/g, "");
}

// "" when the text can be sent, else what's wrong with it.
export function checkMessage(text: string): string {
  const clean = cleanMessage(text);
  if (!clean) return chatMessage("EMPTY_MESSAGE");
  if (clean.length > MAX_MESSAGE) return chatMessage("MESSAGE_TOO_LONG");
  return "";
}

export const CHAT_CODES = ["ORDER_NOT_FOUND", "EMPTY_MESSAGE", "MESSAGE_TOO_LONG", "CHAT_CLOSED", "TOO_FAST", "ACCOUNT_SUSPENDED"] as const;

export function chatMessage(code: string | undefined): string {
  switch (code) {
    case "ORDER_NOT_FOUND":
      return "We couldn't find this order.";
    case "EMPTY_MESSAGE":
      return "Type a message first.";
    case "MESSAGE_TOO_LONG":
      return `Messages can be up to ${MAX_MESSAGE.toLocaleString("en-PH")} characters.`;
    case "CHAT_CLOSED":
      return `This chat is closed. Messages can be sent until ${CHAT_OPEN_HOURS} hours after the order ends.`;
    case "TOO_FAST":
      return "You're sending too fast. Wait a second and try again.";
    case "ACCOUNT_SUSPENDED":
      return "Your account is suspended, so you can't send messages.";
    default:
      return "We couldn't send your message. Check your connection and try again.";
  }
}

// Vendor quick replies: tapping one puts it in the text box (the vendor can add to it).
// "On the way" only fits delivery orders, "Ready for pickup" only pickup orders.
export function quickReplies(fulfillment: Fulfillment): string[] {
  return [fulfillment === "delivery" ? "On the way" : "Ready for pickup", "Sorry, this item is sold out"];
}

// Unread messages per order id, from my_unread_messages().
export type UnreadMap = Map<number, number>;

// Customer Orders tab: the number of orders with unread messages.
export function ordersWithUnread(unread: UnreadMap): number {
  let n = 0;
  for (const count of unread.values()) if (count > 0) n++;
  return n;
}

// Vendor Orders tab: orders that need the vendor, i.e. new (pending) or with unread
// messages. An order that is both counts once.
export function ordersNeedingVendor(orders: { id: number; status: OrderStatus }[], unread: UnreadMap): number {
  const ids = new Set<number>();
  for (const o of orders) if (o.status === "pending") ids.add(o.id);
  for (const [id, count] of unread) if (count > 0) ids.add(id);
  return ids.size;
}

// "2 new" style text for the pill on an order card.
export function unreadText(count: number): string {
  return count > 99 ? "99+ new" : `${count} new`;
}

// The id of the newest own message the other person has read (shows "Seen" under it).
export function lastSeenId(messages: ChatMessage[], viewerId: string): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.sender_id === viewerId) return m.read_at ? m.id : null;
  }
  return null;
}

// "2026-12-01" as a calendar day in the store's time zone.
function dayOf(iso: string | Date, timeZone: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// Day line between messages: "Today", "Yesterday" or "Mon, Nov 30" (store's time zone).
export function chatDayLabel(iso: string, timeZone: string, now: Date = new Date()): string {
  const day = dayOf(iso, timeZone);
  if (day === dayOf(now, timeZone)) return "Today";
  if (day === dayOf(new Date(now.getTime() - 86_400_000), timeZone)) return "Yesterday";
  return new Intl.DateTimeFormat("en-PH", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(
    new Date(iso),
  );
}

// True when a day line goes before message i.
export function startsNewDay(messages: ChatMessage[], i: number, timeZone: string): boolean {
  return i === 0 || dayOf(messages[i].created_at, timeZone) !== dayOf(messages[i - 1].created_at, timeZone);
}

// Under the text box after the order ends: "You can send messages until Dec 2, 3:00 PM."
export function closingText(order: ChatOrder, timeZone: string): string {
  const closes = chatClosesAt(order);
  if (!closes) return "";
  const when = new Intl.DateTimeFormat("en-PH", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(closes);
  return `You can send messages until ${when}.`;
}

// --- Loaders (browser or server client; RLS decides what comes back) ---

// The newest CHAT_PAGE messages of one order, oldest first.
export async function loadChat(supabase: SupabaseClient, orderId: number): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("order_id", orderId)
    .order("id", { ascending: false })
    .limit(CHAT_PAGE);
  if (error) throw new Error(error.message);
  return ((data ?? []) as ChatMessage[]).map((m) => ({ ...m, id: Number(m.id), order_id: Number(m.order_id) })).reverse();
}

// Whether an order has any message (for the Chat button on a closed order).
export async function chatHasMessages(supabase: SupabaseClient, orderId: number): Promise<boolean> {
  const { count, error } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("order_id", orderId);
  if (error) throw new Error(error.message);
  return (count ?? 0) > 0;
}

// Unread messages from the other person, per order.
export async function loadUnread(supabase: SupabaseClient): Promise<UnreadMap> {
  const { data, error } = await supabase.rpc("my_unread_messages");
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as { order_id: number; unread: number }[]).map((r) => [Number(r.order_id), Number(r.unread)]));
}

// The order's status and end time, for the chat screen's refresh.
export async function loadChatOrder(supabase: SupabaseClient, orderId: number): Promise<ChatOrder | null> {
  const { data, error } = await supabase.from("orders").select("status, ended_at").eq("id", orderId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ChatOrder | null) ?? null;
}
