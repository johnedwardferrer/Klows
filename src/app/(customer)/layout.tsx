import { Suspense } from "react";
import { CartBar } from "@/components/customer/cart-bar";
import { CartProvider } from "@/components/customer/cart-provider";
import { LocationProvider } from "@/components/customer/location-provider";
import { TabBar } from "@/components/customer/tab-bar";
import { requireRole } from "@/lib/auth/require-role";

// Shell for every customer screen: location state, the cart (saved per user in this
// browser), the "View cart" bar and the bottom tab bar.
// Each page also calls requireRole("customer") itself (it is cached per request).
export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await requireRole("customer");
  return (
    <LocationProvider>
      <CartProvider userId={userId}>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pb-[calc(76px+env(safe-area-inset-bottom))]">
          {children}
          <Suspense>
            <CartBar />
          </Suspense>
        </div>
        <TabBar />
      </CartProvider>
    </LocationProvider>
  );
}
