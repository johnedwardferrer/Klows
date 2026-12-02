import type { Metadata } from "next";
import { DeleteAccountForm } from "@/components/account/delete-account";
import { TopBar } from "@/components/ui/top-bar";
import { countActiveOrders } from "@/lib/active-orders";
import { requireRole } from "@/lib/auth/require-role";
import { deleteMyAccount } from "../actions";

export const metadata: Metadata = { title: "Delete my account · Klows" };

// Step 18: confirm screen for deleting a customer account.
export default async function DeleteCustomerAccountPage() {
  const { supabase, userId } = await requireRole("customer");
  const activeOrders = await countActiveOrders(supabase);
  return (
    <main>
      <TopBar title="Delete my account" fallback="/account" />
      <div className="px-4 pt-5 pb-8">
        <DeleteAccountForm
          userId={userId}
          role="customer"
          action={deleteMyAccount}
          activeOrders={activeOrders}
          ordersHref="/orders"
        />
      </div>
    </main>
  );
}
