import Link from "next/link";
import { Brand } from "@/components/brand";
import { ChatUnreadProvider } from "@/components/chat/unread-provider";
import { LogoutButton } from "@/components/logout-button";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { VendorTabBar } from "@/components/vendor/vendor-parts";
import { VendorProvider } from "@/components/vendor/vendor-provider";
import { requireRole } from "@/lib/auth/require-role";
import { loadUnread } from "@/lib/chat";
import { loadVendorOrders, type MyStore, type VendorOrder } from "@/lib/vendor-orders";
import { getMyStore } from "./my-store";
import { StoreSetup } from "./store-setup";

// Shell for every vendor screen: the store and its orders (kept live by VendorProvider),
// and the bottom tab bar. Each page also calls requireRole("vendor") itself.
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const { supabase, userId } = await requireRole("vendor");

  let store: MyStore | null;
  let orders: VendorOrder[];
  let unread: Map<number, number>;
  try {
    [store, orders, unread] = await Promise.all([
      getMyStore(supabase),
      loadVendorOrders(supabase),
      // Badges only: a failure starts at none, and the provider's refresh tries again.
      loadUnread(supabase).catch(() => new Map<number, number>()),
    ]);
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

  // Step 13: a vendor account with no store sets one up here (no tabs until it exists).
  if (!store) {
    return (
      <Plain>
        <StoreSetup />
        <div className="px-4 pb-8">
          <LogoutButton />
        </div>
      </Plain>
    );
  }

  return (
    <VendorProvider userId={userId} initialStore={store} initialOrders={orders}>
      <ChatUnreadProvider initial={[...unread]}>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pb-[calc(76px+env(safe-area-inset-bottom))]">
          {children}
        </div>
        <VendorTabBar />
      </ChatUnreadProvider>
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
