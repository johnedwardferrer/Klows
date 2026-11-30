import type { Metadata } from "next";
import { LogoutButton } from "@/components/logout-button";
import { RoleHomeShell } from "@/components/role-home-shell";
import { Notice } from "@/components/ui/notice";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Dashboard · Klows" };

// Vendor dashboard. Placeholder until Step 7 (orders, products, store, tab bar).
export default async function VendorDashboardPage() {
  const { supabase } = await requireRole("vendor");
  const { data, error } = await supabase.rpc("get_my_vendor");
  const store = Array.isArray(data) ? (data[0] as { name: string; is_open: boolean } | undefined) : undefined;

  return (
    <RoleHomeShell heading={store?.name ?? "Your dashboard"} subheading="Vendor dashboard">
      {error ? (
        <Notice tone="error">We couldn&apos;t load your store. Please refresh the page.</Notice>
      ) : store ? (
        <section className="rounded-[20px] border border-line bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold">{store.name}</h2>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                store.is_open ? "bg-green-soft text-primary" : "bg-error-soft text-error"
              }`}
            >
              {store.is_open ? "Open" : "Closed"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            You&apos;re logged in as a vendor. Orders, products and store settings come next.
          </p>
        </section>
      ) : (
        <section className="rounded-[20px] border border-line bg-white p-5 text-center">
          <p className="text-3xl" aria-hidden="true">
            🏪
          </p>
          <h2 className="mt-2 text-lg font-extrabold">No store yet</h2>
          <p className="mt-1 text-sm text-muted">Setting up your store is coming soon.</p>
        </section>
      )}
      <LogoutButton />
    </RoleHomeShell>
  );
}
