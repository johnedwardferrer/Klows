import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { TopBar } from "@/components/customer/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Orders · Klows" };

// Placeholder until Step 6 (order tracking and history).
export default async function OrdersPage() {
  await requireRole("customer");
  return (
    <main>
      <TopBar title="Orders" />
      <EmptyState
        emoji="🧾"
        tone="sky"
        title="No orders yet"
        actions={
          <Link
            href="/browse"
            className={buttonClass()}
          >
            Find something to eat
          </Link>
        }
      >
        Your orders and their status will show here.
      </EmptyState>
    </main>
  );
}
