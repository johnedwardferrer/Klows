"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const TABS: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/home", label: "Home", icon: "home", match: ["/home"] },
  { href: "/browse", label: "Browse", icon: "search", match: ["/browse", "/store", "/product"] },
  { href: "/cart", label: "Cart", icon: "bag", match: ["/cart"] },
  { href: "/orders", label: "Orders", icon: "receipt", match: ["/orders"] },
  { href: "/account", label: "Account", icon: "user", match: ["/account"] },
];

// Customer bottom tab bar (prototype .tabbar).
export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Customer"
      className="fixed inset-x-0 bottom-0 z-[1000] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-xl px-1 pt-1.5 pb-1.5">
        {TABS.map((tab) => {
          const on = tab.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`relative flex min-h-[50px] flex-1 flex-col items-center justify-center gap-[3px] rounded-xl px-0.5 text-[11.5px] font-semibold ${
                on ? "text-primary" : "text-[#77847B]"
              }`}
            >
              {on && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 h-[3px] w-7 rounded-b-[3px] bg-primary"
                />
              )}
              <Icon name={tab.icon} className="h-[23px] w-[23px]" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
