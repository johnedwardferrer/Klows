"use client";

import { TabBar as TabBarBase, type Tab } from "@/components/ui/tab-bar";
import { useCart } from "./cart-provider";

const TABS: Tab[] = [
  { href: "/home", label: "Home", icon: "home", match: ["/home"] },
  { href: "/browse", label: "Browse", icon: "search", match: ["/browse", "/store", "/product"] },
  { href: "/cart", label: "Cart", icon: "bag", match: ["/cart", "/checkout"], badgeLabel: "items" },
  { href: "/orders", label: "Orders", icon: "receipt", match: ["/orders"] },
  { href: "/account", label: "Account", icon: "user", match: ["/account"] },
];

// Customer bottom tab bar, with the number of items in the cart on the Cart tab.
export function TabBar() {
  const { count } = useCart();
  return (
    <TabBarBase label="Customer" tabs={TABS.map((t) => (t.href === "/cart" ? { ...t, badge: count } : t))} />
  );
}
