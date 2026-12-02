"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { markChatRead as markCustomerRead, sendMessage as sendAsCustomer } from "@/app/(customer)/orders/actions";
import { markChatRead as markVendorRead, sendMessage as sendAsVendor } from "@/app/vendor/actions";
import { useChatUnread } from "@/components/chat/unread-provider";
import { Icon } from "@/components/icons";
import { Notice } from "@/components/ui/notice";
import { ScrollRow } from "@/components/ui/scroll-row";
import { chipClass } from "@/components/ui/chip";
import { useLive } from "@/components/use-live-orders";
import {
  COUNTER_FROM,
  MAX_MESSAGE,
  SEND_GAP_MS,
  chatDayLabel,
  chatMessage,
  checkMessage,
  cleanMessage,
  closingText,
  isChatOpen,
  lastSeenId,
  loadChat,
  loadChatOrder,
  quickReplies,
  startsNewDay,
  type ChatMessage,
} from "@/lib/chat";
import { formatClock } from "@/lib/format";
import { STATUS_TEXT, type Fulfillment, type OrderStatus } from "@/lib/orders";
import { createClient } from "@/lib/supabase/client";
import { VENDOR_STATUS_TEXT } from "@/lib/vendor-orders";

type Props = {
  role: "customer" | "vendor";
  orderId: number;
  // The other person: the store's name (customer) or the customer's name (vendor).
  otherName: string;
  initialOrder: { status: OrderStatus; ended_at: string | null };
  fulfillment: Fulfillment;
  timeZone: string; // the store's
  viewerId: string;
  initialMessages: ChatMessage[];
  backHref: string;
};

type Pending = { key: number; body: string };

// Near the bottom = within this many px (then new messages scroll into view).
const NEAR_BOTTOM = 120;

// Order chat screen (Step 14), shared by the customer (/orders/[id]/chat) and the vendor
// (/vendor/orders/[id]/chat). Full screen, sized to the visual viewport, so the text box
// stays right above the phone keyboard. Live: Realtime on this order's messages and the
// order itself, plus the 10-second refresh and a refresh when the page is visible again.
export function ChatView({
  role,
  orderId,
  otherName,
  initialOrder,
  fulfillment,
  timeZone,
  viewerId,
  initialMessages,
  backHref,
}: Props) {
  const router = useRouter();
  const { refresh: refreshUnread } = useChatUnread();
  const [messages, setMessages] = useState(initialMessages);
  const [order, setOrder] = useState(initialOrder);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [cooling, setCooling] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const seq = useRef(0);
  const pendingKey = useRef(0);
  const marking = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const lastCount = useRef(initialMessages.length);
  const viewport = useVisualViewport();

  const send = role === "customer" ? sendAsCustomer : sendAsVendor;
  const markRead = role === "customer" ? markCustomerRead : markVendorRead;

  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const supabase = createClient();
      const [fresh, freshOrder] = await Promise.all([loadChat(supabase, orderId), loadChatOrder(supabase, orderId)]);
      if (mine !== seq.current) return;
      setMessages((old) => merge(old, fresh));
      if (freshOrder) setOrder(freshOrder);
      setNow(new Date());
      setRefreshFailed(false);
    } catch (err) {
      if (mine !== seq.current) return;
      console.error("Refreshing the chat failed:", err);
      setRefreshFailed(true);
    }
  }, [orderId]);

  useLive(refetch, [
    { table: "messages", filter: `order_id=eq.${orderId}` },
    { table: "orders", filter: `id=eq.${orderId}` },
  ]);

  // Mark the other person's messages read while this screen is open and visible.
  useEffect(() => {
    const unreadHere = messages.some((m) => m.sender_id !== viewerId && !m.read_at);
    if (!unreadHere || marking.current) return;
    const mark = async () => {
      if (document.visibilityState !== "visible") return;
      marking.current = true;
      try {
        await markRead(orderId);
        await Promise.all([refreshUnread(), refetch()]);
      } catch (err) {
        console.warn("Marking messages read failed:", err);
      } finally {
        marking.current = false;
      }
    };
    void mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [messages, viewerId, orderId, markRead, refreshUnread, refetch]);

  // Keep the newest message in view: on new messages (when already near the bottom or when
  // it's your own) and when the keyboard opens or closes.
  const total = messages.length + pending.length;
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const grew = total > lastCount.current;
    lastCount.current = total;
    const lastIsMine = pending.length > 0 || messages[messages.length - 1]?.sender_id === viewerId;
    if (nearBottom.current || (grew && lastIsMine)) {
      el.scrollTop = el.scrollHeight;
      nearBottom.current = true;
      setShowJump(false);
    } else if (grew) {
      setShowJump(true);
    }
  }, [total, messages, pending.length, viewerId]);

  const vvHeight = viewport?.height;
  useLayoutEffect(() => {
    const el = list.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [vvHeight]);

  function onScroll() {
    const el = list.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
    if (nearBottom.current) setShowJump(false);
  }

  function jumpDown() {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setShowJump(false);
  }

  const open = isChatOpen(order, now);
  const problem = text ? checkMessage(text) : "";
  const canSend = open && !cooling && cleanMessage(text) !== "" && !problem;

  async function doSend() {
    if (!canSend) return;
    const body = cleanMessage(text);
    const key = ++pendingKey.current;
    setPending((p) => [...p, { key, body }]);
    setText("");
    setError("");
    setCooling(true);
    window.setTimeout(() => setCooling(false), SEND_GAP_MS);
    let res: Awaited<ReturnType<typeof send>>;
    try {
      res = await send(orderId, body);
    } catch {
      res = { ok: false, message: chatMessage("NETWORK") };
    }
    setPending((p) => p.filter((x) => x.key !== key));
    if (res.ok) {
      const sent = res.sent;
      setMessages((old) => merge(old, [sent]));
    } else {
      setError(res.message);
      // Give the text back so nothing typed is lost.
      setText((t) => (t ? t : body));
      if (res.code === "CHAT_CLOSED") void refetch();
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on a computer; on a phone Enter is a new line and the Send button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      void doSend();
    }
  }

  // Grow the text box with its text, up to about 5 lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const statusText = role === "customer" ? STATUS_TEXT[order.status] : VENDOR_STATUS_TEXT[order.status];
  const seenId = lastSeenId(messages, viewerId);
  const closing = open ? closingText(order, timeZone) : "";

  return (
    <main
      data-testid="chat-screen"
      className="fixed inset-x-0 top-0 z-[1100] mx-auto flex h-dvh max-w-(--app-w) flex-col bg-bg"
      style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
    >
      <header className="flex-none border-b border-line bg-surface">
        <div className="mx-auto flex min-h-[54px] w-full max-w-xl items-center gap-1.5 px-2.5 py-1.5">
          <button
            type="button"
            aria-label="Back"
            onClick={() => {
              if (window.history.length > 1) router.back();
              else router.push(backHref);
            }}
            className="grid h-11 w-11 flex-none place-items-center rounded-full active:bg-line"
          >
            <Icon name="back" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] leading-tight font-bold">Chat with {otherName}</h1>
            <p className="truncate text-[13px] text-muted" data-testid="chat-subtitle">
              Order #{orderId} · {statusText}
            </p>
          </div>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          ref={list}
          onScroll={onScroll}
          className="h-full overflow-y-auto overscroll-contain"
          aria-live="polite"
          data-testid="chat-list"
        >
          <div className="mx-auto w-full max-w-xl px-4 pt-3 pb-4">
            {refreshFailed && (
              <div className="mb-3">
                <Notice tone="error">We couldn&apos;t refresh the chat. Trying again…</Notice>
              </div>
            )}
            {messages.length === 0 && pending.length === 0 ? (
              <div className="mx-auto mt-10 max-w-xs text-center" data-testid="chat-empty">
                <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
                  <Icon name="chat" className="h-7 w-7" />
                </span>
                <p className="font-bold">No messages yet</p>
                <p className="mt-1 text-[14px] text-muted">
                  {!open
                    ? "This chat is closed."
                    : role === "customer"
                      ? `Ask ${otherName} about your order here, like “less spicy” or “I’m at the gate”.`
                      : "Send the customer a message about this order."}
                </p>
              </div>
            ) : (
              <ol className="grid gap-1.5">
                {messages.map((m, i) => {
                  const mine = m.sender_id === viewerId;
                  const newDay = startsNewDay(messages, i, timeZone);
                  const sameAsPrev = !newDay && messages[i - 1]?.sender_id === m.sender_id;
                  return (
                    <li key={m.id} className={sameAsPrev ? "" : "mt-2"}>
                      {newDay && (
                        <p className="my-2 text-center text-[12px] font-semibold text-muted">
                          {chatDayLabel(m.created_at, timeZone, now)}
                        </p>
                      )}
                      <Bubble mine={mine} body={m.body} testId={mine ? "msg-mine" : "msg-theirs"}>
                        {formatClock(m.created_at, timeZone)}
                        {m.id === seenId && <span data-testid="msg-seen"> · Seen</span>}
                      </Bubble>
                    </li>
                  );
                })}
                {pending.map((p) => (
                  <li key={`p${p.key}`} className="mt-2">
                    <Bubble mine body={p.body} testId="msg-sending">
                      Sending…
                    </Bubble>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
        {showJump && (
          <button
            type="button"
            onClick={jumpDown}
            className="absolute bottom-3 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-white shadow-raised"
          >
            New messages
            <Icon name="chev" className="h-4 w-4 rotate-90" />
          </button>
        )}
      </div>

      <footer className="flex-none border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" data-testid="chat-footer">
        <div className="mx-auto w-full max-w-xl px-3 pt-2 pb-2">
          {error && (
            <div className="mb-2">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {!open ? (
            <p className="px-1 py-3 text-center text-[14px] text-muted" data-testid="chat-closed">
              This chat is closed. Messages can be sent until 24 hours after the order ends.
            </p>
          ) : (
            <>
              {role === "vendor" && (
                <ScrollRow label="Quick replies" className="mb-2">
                  {quickReplies(fulfillment).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={chipClass(false, "min-h-10")}
                      onClick={() => {
                        setText(q);
                        setError("");
                        box.current?.focus();
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </ScrollRow>
              )}
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void doSend();
                }}
              >
                <label htmlFor="chat-text" className="sr-only">
                  Message
                </label>
                <textarea
                  id="chat-text"
                  ref={box}
                  rows={1}
                  value={text}
                  maxLength={MAX_MESSAGE}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError("");
                  }}
                  onKeyDown={onKeyDown}
                  placeholder="Type a message"
                  enterKeyHint="send"
                  data-testid="chat-input"
                  // 16 px so phones don't zoom in on focus.
                  className="max-h-[132px] min-h-11 flex-1 resize-none rounded-[22px] bg-line px-4 py-[10px] text-base leading-6 outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  type="submit"
                  aria-label="Send"
                  disabled={!canSend}
                  data-testid="chat-send"
                  // Keep the keyboard open: don't take focus away from the text box.
                  onPointerDown={(e) => e.preventDefault()}
                  className="grid h-11 w-11 flex-none place-items-center rounded-full bg-primary text-white active:bg-primary-dark disabled:opacity-40"
                >
                  <Icon name="send" className="h-5 w-5" />
                </button>
              </form>
              {(text.length >= COUNTER_FROM || closing) && (
                <div className="mt-1 flex justify-between gap-3 px-2 text-[12px] text-muted">
                  <span>{closing}</span>
                  {text.length >= COUNTER_FROM && (
                    <span className="flex-none">
                      {text.length.toLocaleString("en-PH")}/{MAX_MESSAGE.toLocaleString("en-PH")}
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </footer>
    </main>
  );
}

function Bubble({
  mine,
  body,
  testId,
  children,
}: {
  mine: boolean;
  body: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`} data-testid={testId}>
      <p
        className={`max-w-[82%] rounded-[18px] px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere] ${
          mine ? "rounded-br-md bg-primary text-white" : "rounded-bl-md bg-surface text-ink shadow-card"
        }`}
      >
        {body}
      </p>
      <span className="mt-0.5 px-1 text-[11.5px] text-muted">{children}</span>
    </div>
  );
}

// Messages can't be edited or deleted, so old ∪ fresh (fresh wins, e.g. a new read_at).
function merge(old: ChatMessage[], fresh: ChatMessage[]): ChatMessage[] {
  const byId = new Map(old.map((m) => [m.id, m]));
  for (const m of fresh) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// The visible part of the screen. With the keyboard open it is smaller than the window (on
// iPhones the window doesn't shrink), so the chat sizes itself to it and the text box stays
// right above the keyboard. Not while pinch-zoomed. null on the server or without support.
type Box = { top: number; height: number };

function subscribeViewport(onChange: () => void) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener("resize", onChange);
  vv.addEventListener("scroll", onChange);
  window.addEventListener("resize", onChange);
  return () => {
    vv.removeEventListener("resize", onChange);
    vv.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

function readViewport(): string {
  const vv = window.visualViewport;
  if (!vv || vv.scale > 1.05) return "";
  return `${Math.round(vv.offsetTop)},${Math.round(vv.height)}`;
}

function useVisualViewport(): Box | null {
  const key = useSyncExternalStore(subscribeViewport, readViewport, () => "");
  if (!key) return null;
  const [top, height] = key.split(",").map(Number);
  return { top, height };
}
