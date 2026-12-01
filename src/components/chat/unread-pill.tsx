import { Icon } from "@/components/icons";
import { unreadText } from "@/lib/chat";

// "💬 2 new" on an order card or the Chat button when the other person sent messages you
// haven't read (Step 14). Shows nothing when there are none.
export function UnreadPill({ count, className = "" }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      data-testid="unread-pill"
      className={`inline-flex flex-none items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[12px] font-bold text-white ${className}`}
    >
      <Icon name="chat" className="h-3.5 w-3.5" />
      {unreadText(count)}
      <span className="sr-only">{count === 1 ? "message" : "messages"}</span>
    </span>
  );
}
