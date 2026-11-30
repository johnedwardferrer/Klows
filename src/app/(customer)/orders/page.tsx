import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { TopBar } from "@/components/customer/top-bar";
import { requireRole } from "@/lib/auth/require-role";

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
            className="inline-flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 font-bold text-ink"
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
