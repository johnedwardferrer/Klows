import { Suspense } from "react";
import { ChatUnreadProvider } from "@/components/chat/unread-provider";
import { CartBar } from "@/components/customer/cart-bar";
import { CartProvider } from "@/components/customer/cart-provider";
import { FavoritesProvider } from "@/components/customer/favorites-provider";
import { loadFavoriteIds } from "@/lib/favorites";
import { LocationProvider } from "@/components/customer/location-provider";
import { TabBar } from "@/components/customer/tab-bar";
import { WhenProvider } from "@/components/customer/when-provider";
import { requireRole } from "@/lib/auth/require-role";
import { loadUnread } from "@/lib/chat";
import { loadNotifications } from "@/lib/notifications";
import { NotificationProvider } from "@/components/notifications/notification-provider";

// Shell for every customer screen: location state, when the customer wants their food
// (ASAP or a time today), the cart (saved per user in this
// browser), unread chat messages (Step 14), notifications (Step 15), the "View cart" bar and the bottom tab bar.
// Each page also calls requireRole("customer") itself (it is cached per request).
export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { supabase, userId } = await requireRole("customer");
  // Badges only: a failure starts at none, and the provider's refresh tries again.
  // Notifications (Step 15): a failure starts empty, and the provider loads them again.
  // Favorites (Step 16): a failure starts as null, and the provider loads them again.
  const [unread, notifications, favorites] = await Promise.all([
    loadUnread(supabase).catch(() => new Map<number, number>()),
    loadNotifications(supabase).catch(() => null),
    loadFavoriteIds(supabase).catch(() => null),
  ]);
  return (
    <LocationProvider>
      <WhenProvider>
        <CartProvider userId={userId}>
          <FavoritesProvider initial={favorites}>
          <ChatUnreadProvider initial={[...unread]}>
            <NotificationProvider role="customer" userId={userId} initial={notifications}>
              <div className="app-wide mx-auto flex w-full max-w-(--app-w) flex-1 flex-col pb-[calc(76px+env(safe-area-inset-bottom))]">
                {children}
                <Suspense>
                  <CartBar />
                </Suspense>
              </div>
              <TabBar />
            </NotificationProvider>
          </ChatUnreadProvider>
          </FavoritesProvider>
        </CartProvider>
      </WhenProvider>
    </LocationProvider>
  );
}
