"use client";

import { TabBar as TabBarBase, type Tab } from "@/components/ui/tab-bar";
import { useChatUnread } from "@/components/chat/unread-provider";
import { ordersWithUnread } from "@/lib/chat";
import { useCart } from "./cart-provider";

const TABS: Tab[] = [
  { href: "/home", label: "Home", icon: "home", match: ["/home"] },
  { href: "/browse", label: "Browse", icon: "search", match: ["/browse", "/store", "/product"] },
  { href: "/cart", label: "Cart", icon: "bag", match: ["/cart", "/checkout"], badgeLabel: "items" },
  { href: "/orders", label: "Orders", icon: "receipt", match: ["/orders"], badgeLabel: "orders with new messages" },
  { href: "/account", label: "Account", icon: "user", match: ["/account"] },
];

// Customer bottom tab bar, with the number of items in the cart on the Cart tab and the
// number of orders with unread chat messages on the Orders tab (Step 14).
export function TabBar() {
  const { count } = useCart();
  const { unread } = useChatUnread();
  const badges: Record<string, number> = { "/cart": count, "/orders": ordersWithUnread(unread) };
  return <TabBarBase label="Customer" tabs={TABS.map((t) => (t.href in badges ? { ...t, badge: badges[t.href] } : t))} />;
}
