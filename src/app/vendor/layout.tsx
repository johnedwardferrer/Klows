import Link from "next/link";
import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { VendorTabBar } from "@/components/vendor/vendor-parts";
import { VendorProvider } from "@/components/vendor/vendor-provider";
import { requireRole } from "@/lib/auth/require-role";
import { loadVendorOrders, type MyStore, type VendorOrder } from "@/lib/vendor-orders";
import { getMyStore } from "./my-store";

// Shell for every vendor screen: the store and its orders (kept live by VendorProvider),
// and the bottom tab bar. Each page also calls requireRole("vendor") itself.
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const { supabase, userId } = await requireRole("vendor");

  let store: MyStore | null;
  let orders: VendorOrder[];
  try {
    [store, orders] = await Promise.all([getMyStore(supabase), loadVendorOrders(supabase)]);
  } catch (err) {
    console.error("Loading the vendor's store failed:", err);
    return (
      <Plain>
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your store"
          actions={
            <>
              <Link href="/vendor" className={buttonClass()}>
                Try again
              </Link>
              <LogoutButton />
            </>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </Plain>
    );
  }

  // Creating a store from the app is planned for Milestone 2 (CLAUDE.md).
  if (!store) {
    return (
      <Plain>
        <EmptyState emoji="🏪" tone="lilac" title="No store yet" actions={<LogoutButton />}>
          This vendor account doesn&apos;t have a store on Klows yet. Setting up a store from the app is
          coming in a later version.
        </EmptyState>
      </Plain>
    );
  }

  return (
    <VendorProvider userId={userId} initialStore={store} initialOrders={orders}>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pb-[calc(76px+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <VendorTabBar />
    </VendorProvider>
  );
}

function Plain({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl">
      <header className="border-b border-line bg-surface px-4 py-4">
        <Brand />
      </header>
      {children}
    </main>
  );
}
