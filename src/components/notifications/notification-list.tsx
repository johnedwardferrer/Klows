"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { safeLink, timeAgo, type Notification, type NotificationKind } from "@/lib/notifications";
import { useNotifications } from "./notification-provider";

const ICONS: Record<NotificationKind, IconName> = {
  new_order: "receipt",
  order_status: "receipt",
  message: "chat",
  review: "star",
  review_reply: "star",
};

// The Notifications screen for both roles (Step 15): newest first, unread highlighted,
// tap opens the page (which marks it read), "Mark all as read".
export function NotificationList({ fallback }: { fallback: string }) {
  const { data, failed, refresh, markRead } = useNotifications();
  const [now, setNow] = useState(() => new Date());
  const [marking, setMarking] = useState(false);

  // Keeps "5 min ago" current.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const unread = data?.unread ?? 0;

  return (
    <main>
      <TopBar
        title="Notifications"
        fallback={fallback}
        end={
          unread > 0 ? (
            <button
              type="button"
              disabled={marking}
              onClick={async () => {
                setMarking(true);
                await markRead(null);
                setMarking(false);
              }}
              className="min-h-11 flex-none rounded-full px-3 text-[14px] font-semibold text-primary active:bg-primary-soft disabled:opacity-50"
            >
              Mark all as read
            </button>
          ) : null
        }
      />

      {!data && !failed && (
        <div className="grid gap-2 px-4 pt-4" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-card bg-surface shadow-card" />
          ))}
        </div>
      )}

      {!data && failed && (
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your notifications"
          actions={<Button onClick={() => void refresh()}>Try again</Button>}
        >
          Check your connection and try again.
        </EmptyState>
      )}

      {data && data.list.length === 0 && (
        <EmptyState emoji="🔔" title="No notifications yet">
          Orders, messages and reviews will show up here.
        </EmptyState>
      )}

      {data && data.list.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 px-4 pt-4 pb-6" data-testid="notification-list">
          {data.list.map((n) => (
            <Row key={n.id} n={n} now={now} />
          ))}
        </ul>
      )}
    </main>
  );
}

// Tapping opens the link; arriving on that page marks it read (NotificationProvider), so a
// pending write never holds up the page change.
function Row({ n, now }: { n: Notification; now: Date }) {
  const link = safeLink(n.link);
  const unread = !n.read_at;
  const inner = (
    <>
      <span
        className={`grid h-10 w-10 flex-none place-items-center rounded-full ${
          unread ? "bg-primary text-white" : "bg-line text-muted"
        }`}
      >
        <Icon name={ICONS[n.kind] ?? "bell"} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={`line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug ${unread ? "font-bold" : "font-semibold"}`}>{n.title}</span>
          <span className="flex-none text-[12px] text-muted">{timeAgo(n.created_at, now)}</span>
        </span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-[13.5px] text-muted">{n.body}</span>}
        {n.order_id && n.kind === "message" && (
          <span className="mt-0.5 block text-[12px] font-semibold text-muted">Order #{n.order_id}</span>
        )}
      </span>
      {unread && <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-primary" aria-label="Unread" />}
    </>
  );
  const cls = `flex min-h-[64px] items-start gap-3 rounded-card p-3.5 shadow-card ${
    unread ? "bg-primary-soft" : "bg-surface"
  }`;
  return (
    <li data-testid="notification" data-unread={unread ? "1" : "0"}>
      {link ? (
        <Link href={link} className={`${cls} active:opacity-80`}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}
