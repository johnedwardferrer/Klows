"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { badgeText } from "@/lib/notifications";
import { useNotifications } from "./notification-provider";

// Bell in the header of the tab screens (Step 15), with the number of unread notifications.
export function BellButton({ className = "" }: { className?: string }) {
  const { data, href } = useNotifications();
  const unread = data?.unread ?? 0;
  return (
    <Link
      href={href}
      data-testid="bell"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className={`relative grid h-11 w-11 flex-none place-items-center rounded-full text-ink active:bg-line ${className}`}
    >
      <Icon name="bell" className="h-6 w-6" />
      {unread > 0 && (
        <span
          data-testid="bell-count"
          aria-hidden="true"
          className="absolute top-0.5 right-0 min-w-[20px] rounded-full bg-primary px-1.5 text-center text-[11.5px] leading-[20px] font-bold text-white ring-2 ring-surface"
        >
          {badgeText(unread)}
        </span>
      )}
    </Link>
  );
}
