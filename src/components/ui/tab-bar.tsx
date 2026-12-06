"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type Tab = {
  href: string;
  label: string;
  icon: IconName;
  // Paths that make this tab active (the path itself or anything under it).
  match: string[];
  // Optional number shown on the icon, e.g. cart items or new orders.
  badge?: number;
  // Screen reader text for the badge, e.g. "items" or "new orders".
  badgeLabel?: string;
};

// Bottom tab bar (prototype .tabbar). The active tab is ube.
export function TabBar({ label, tabs }: { label: string; tabs: Tab[] }) {
  const pathname = usePathname();
  // Chat screens (Step 14) are full screen: no tab bar under the text box.
  if (pathname.endsWith("/chat")) return null;
  const isOn = (m: string) => pathname === m || pathname.startsWith(`${m}/`);
  // The most specific match wins, so "/vendor" (Dashboard) isn't active on "/vendor/orders".
  const active = tabs
    .map((t) => ({ href: t.href, len: Math.max(-1, ...t.match.filter(isOn).map((m) => m.length)) }))
    .reduce((best, t) => (t.len > best.len ? t : best), { href: "", len: -1 }).href;

  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-[1000] mx-auto max-w-(--app-w) border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-xl px-1 pt-1.5 pb-1.5">
        {tabs.map((tab) => {
          const on = tab.href === active;
          const badge = tab.badge ?? 0;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`relative flex min-h-[50px] flex-1 flex-col items-center justify-center gap-[3px] rounded-btn px-0.5 text-[11.5px] font-semibold transition-colors ${
                on ? "text-primary" : "text-muted hover:text-ink"
              }`}
            >
              <span className="relative">
                {/* Active tab: the icon sits on a small ube-soft pill (behind it, so the tab
                    keeps its size). */}
                {on && (
                  <span aria-hidden="true" className="absolute -inset-x-3.5 -inset-y-0.5 rounded-full bg-primary-soft" />
                )}
                <Icon name={tab.icon} className="relative h-[23px] w-[23px]" />
                {badge > 0 && (
                  <span
                    aria-hidden="true"
                    data-testid={`badge-${tab.label.toLowerCase()}`}
                    className="absolute -top-1.5 -right-2.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] leading-none font-bold text-white tabular-nums"
                  >
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </span>
              {tab.label}
              {badge > 0 && (
                <span className="sr-only">
                  , {badge} {tab.badgeLabel ?? ""}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
