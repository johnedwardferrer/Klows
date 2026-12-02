import type { Metadata } from "next";
import { DeleteAccountForm } from "@/components/account/delete-account";
import { TopBar } from "@/components/ui/top-bar";
import { countActiveOrders } from "@/lib/active-orders";
import { requireRole } from "@/lib/auth/require-role";
import { deleteMyAccount } from "../../actions";

export const metadata: Metadata = { title: "Delete my account · Klows" };

// Step 18: confirm screen for deleting a vendor account (and its store).
export default async function DeleteVendorAccountPage() {
  const { supabase, userId } = await requireRole("vendor");
  const activeOrders = await countActiveOrders(supabase);
  return (
    <main>
      <TopBar title="Delete my account" fallback="/vendor/account" />
      <div className="px-4 pt-4 pb-6">
        <DeleteAccountForm
          userId={userId}
          role="vendor"
          action={deleteMyAccount}
          activeOrders={activeOrders}
          ordersHref="/vendor/orders"
        />
      </div>
    </main>
  );
}
