import { LocationProvider } from "@/components/customer/location-provider";
import { TabBar } from "@/components/customer/tab-bar";
import { requireRole } from "@/lib/auth/require-role";

// Shell for every customer screen: location state + bottom tab bar.
// Each page also calls requireRole("customer") itself (it is cached per request).
export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  await requireRole("customer");
  return (
    <LocationProvider>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pb-[calc(76px+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <TabBar />
    </LocationProvider>
  );
}
