import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { TopBar } from "@/components/customer/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Cart · Klows" };

// Placeholder until Step 6 (cart and checkout).
export default async function CartPage() {
  await requireRole("customer");
  return (
    <main>
      <TopBar title="Cart" />
      <EmptyState
        emoji="🛍️"
        tone="yellow"
        title="Your cart is empty"
        actions={
          <Link
            href="/browse"
            className={buttonClass()}
          >
            Browse food
          </Link>
        }
      >
        Ordering is coming soon. For now, browse the vendors near you.
      </EmptyState>
    </main>
  );
}
